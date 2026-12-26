#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""oracle.py — 独立复算与基线写盘（纯 Python，只用标准库，不 import 前端任何代码）

用法：
    python3 tools/oracle.py --write     # 现算基线并写 baseline/circuit_baseline.json
    python3 tools/oracle.py --check     # 重算并与现有基线逐键比对，不一致即非零退出
    python3 tools/oracle.py --print     # 只打印关键数字，不写文件

口径（与 02_input/params/solver.json 一致）：
    * 前端步长 dt = 2.5e-6 s，梯形法，MNA 节点分析，一致化初始条件；
    * 本脚本另用 dt/10 = 2.5e-7 s 复算一遍，作为「比前端细 10 倍」的参照；
    * 采样每 24 步一点（0.06 ms），6 ms 整段 100 点；
    * τ 拟合在对 63.2% 阀值的首个穿越区间上做线性插值。

本文件里刻意不引用 03_reference/src 的任何模块：清洗、网表、伴随模型、求解器
都在这里另写一份，与前端 parseCases.ts / mna.ts 互为参照，谁也不算数。
"""

import argparse
import csv
import hashlib
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PARAMS = ROOT / "02_input" / "params"
BASELINE = ROOT / "03_reference" / "baseline" / "circuit_baseline.json"

SAMPLE_STRIDE = 24
PROBE_STEPS = [24, 48, 96, 120, 240]
FULL_TAIL_STEPS = 2400          # 6 ms / 2.5 µs

R_RANGE = (200.0, 2400.0)
C_RANGE = (0.1, 2.2)
L_RANGE = (0.0, 200.0)
V_RANGE = (1.0, 12.0)

# ---------------------------------------------------------------- 素材清洗口径

_SUFFIX = {
    "r_ohm": {"kohm": 1e3, "kω": 1e3, "k": 1e3, "ohm": 1.0, "ω": 1.0, "ω": 1.0, "mohm": 1e-3},
    "c_uf": {"nf": 1e-3, "uf": 1.0, "µf": 1.0, "mf": 1e3, "pf": 1e-6},
    "l_mh": {"mh": 1.0, "uh": 1e-3, "h": 1e3, "nh": 1e-6},
    "vsrc_v": {"v": 1.0, "mv": 1e-3},
}
_RANGE = {"r_ohm": R_RANGE, "c_uf": C_RANGE, "l_mh": L_RANGE, "vsrc_v": V_RANGE}
_NUM = re.compile(r"^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*([A-Za-zµΩω]*)$")


class CleaningError(ValueError):
    """素材清洗失败：带行号，禁止静默猜测。"""


def parse_field(raw, field, row_no, defaults):
    text = "" if raw is None else raw.strip()
    if text == "":
        if field == "vsrc_v":
            return float(defaults["vsrc_v"])
        if field == "l_mh":
            return 0.0
        raise CleaningError("cases.csv 第 %d 行 %s 留空且无默认值" % (row_no, field))
    m = _NUM.match(text.replace(" ", "").replace("\u3000", ""))
    if not m:
        raise CleaningError("cases.csv 第 %d 行 %s=%r 不是数值" % (row_no, field, raw))
    value = float(m.group(1))
    suffix = m.group(2).lower()
    table = _SUFFIX[field]
    if suffix:
        if suffix not in table:
            raise CleaningError(
                "cases.csv 第 %d 行 %s=%r 后缀 %r 不在字段字典枚举内" % (row_no, field, raw, suffix)
            )
        value *= table[suffix]
    lo, hi = _RANGE[field]
    if not (lo - 1e-12 <= value <= hi + 1e-12):
        raise CleaningError(
            "cases.csv 第 %d 行 %s=%r 换算后为 %g，超出字段字典范围 %g 至 %g（不得静默猜测）"
            % (row_no, field, raw, value, lo, hi)
        )
    return value


def clean_cases(path):
    """返回 (rows, dirty_ids)；rows 为清洗后的 12 行工况字典，顺序与 case_id 不变。"""
    with path.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        rows, dirty = [], []
        for i, rec in enumerate(reader, start=2):  # 第 1 行是表头
            raw_c = (rec["C_uf"] or "").strip()
            raw_r = (rec["R_ohm"] or "").strip()
            raw_l = (rec["L_mh"] or "").strip()
            raw_v = (rec["Vsrc_V"] or "").strip()
            row = {
                "case_id": rec["case_id"].strip(),
                "topology": rec["topology"].strip(),
                "src_type": rec["src_type"].strip(),
                "node_count": int(rec["node_count"]),
                "note": (rec.get("note") or "").strip(),
            }
            defaults = {"vsrc_v": 5.0}
            row["r_ohm"] = parse_field(raw_r, "r_ohm", i, defaults)
            row["l_mh"] = parse_field(raw_l, "l_mh", i, defaults)
            row["c_uf"] = parse_field(raw_c, "c_uf", i, defaults)
            row["vsrc_v"] = parse_field(raw_v, "vsrc_v", i, defaults)
            if any(x == "" for x in (raw_c, raw_r, raw_l, raw_v)) or any(
                not re.fullmatch(r"[+-]?\d+(?:\.\d+)?", x) for x in (raw_c, raw_r, raw_l, raw_v) if x
            ):
                dirty.append(row["case_id"])
            rows.append(row)
    if len(rows) != 12:
        raise CleaningError("cases.csv 清洗后应为 12 行，实为 %d 行" % len(rows))
    return rows, dirty


# ---------------------------------------------------------------- 网表与 MNA

def build_netlist(topology, R, L, C, Vsrc):
    """节点：0 = 参考地，1 = 源正端，2 / 3 = 内部节点。返回 (elements, node_count)。"""
    els = [
        {"kind": "vsrc", "a": 1, "b": 0, "value": float(Vsrc), "name": "Vsrc"},
        {"kind": "R", "a": 1, "b": 2, "value": float(R), "name": "R"},
    ]
    if topology == "rc_charge":
        els.append({"kind": "C", "a": 2, "b": 0, "value": float(C), "name": "C"})
        nn = 3
    elif topology == "rl_start":
        els.append({"kind": "L", "a": 2, "b": 0, "value": float(L), "name": "L"})
        nn = 3
    elif topology == "rlc_step":
        els.append({"kind": "L", "a": 2, "b": 3, "value": float(L), "name": "L"})
        els.append({"kind": "C", "a": 3, "b": 0, "value": float(C), "name": "C"})
        nn = 4
    else:
        raise ValueError("未知拓扑 %r" % topology)
    return els, nn


def gauss(A, b):
    """列主元高斯消元（稠密二维数组）。"""
    n = len(b)
    for i in range(n):
        p, best = i, abs(A[i][i])
        for r in range(i + 1, n):
            if abs(A[r][i]) > best:
                best, p = abs(A[r][i]), r
        if best == 0.0:
            raise ZeroDivisionError("MNA 矩阵奇异：第 %d 列无主元" % i)
        if p != i:
            A[i], A[p] = A[p], A[i]
            b[i], b[p] = b[p], b[i]
        piv = A[i][i]
        for r in range(i + 1, n):
            f = A[r][i] / piv
            if f:
                A[r][i] = 0.0
                for c in range(i + 1, n):
                    A[r][c] -= f * A[i][c]
                b[r] -= f * b[i]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        s = b[i]
        for c in range(i + 1, n):
            s -= A[i][c] * x[c]
        x[i] = s / A[i][i]
    return x


def operating_point(els, nn, t=0.0):
    """一致化初始条件（t = 0+）：电容视作 0 V 理想源、电感视作开路（i = 0）。

    梯形法第一步要用到「上一时刻」的电容电流；从 v = 0、i = 0 冷启动时，
    第一步只走到解析解的一半（RC 参考工况 v(0.06 ms) 会差 1.18e-3 相对误差），
    所以要先把 t = 0+ 的支路电流解出来当历史量。
    """
    nv = nn - 1
    vsrcs = [e for e in els if e["kind"] == "vsrc"]
    caps = [e for e in els if e["kind"] == "C"]
    n = nv + len(vsrcs) + len(caps)
    A = [[0.0] * n for _ in range(n)]
    b = [0.0] * n
    for e in els:
        if e["kind"] == "R":
            g = 1.0 / e["value"]
            a, bb = e["a"], e["b"]
            if a:
                A[a - 1][a - 1] += g
            if bb:
                A[bb - 1][bb - 1] += g
            if a and bb:
                A[a - 1][bb - 1] -= g
                A[bb - 1][a - 1] -= g
    row = nv
    for e in vsrcs:
        A[e["a"] - 1][row] += 1.0
        A[row][e["a"] - 1] += 1.0
        b[row] = e["value"]
        row += 1
    for e in caps:  # 电容短路：v_a - v_b = 0，支路电流作未知量
        a, bb = e["a"], e["b"]
        if a:
            A[a - 1][row] += 1.0
        if bb:
            A[bb - 1][row] -= 1.0
        if a:
            A[row][a - 1] += 1.0
        if bb:
            A[row][bb - 1] -= 1.0
        b[row] = 0.0
        row += 1
    x = gauss(A, b)
    v = [0.0] * nn
    for i in range(1, nn):
        v[i] = x[i - 1]
    state, row = {}, nv + len(vsrcs)
    for e in caps:
        state[e["name"]] = (v[e["a"]] - v[e["b"]], x[row])
        row += 1
    for e in els:
        if e["kind"] == "L":
            state[e["name"]] = (v[e["a"]] - v[e["b"]], 0.0)  # 电感开路，起始电流为 0
    return state, v


def simulate(topology, R, L, C, Vsrc, h, nsteps, stride=SAMPLE_STRIDE,
             method="trap", src=None, want_residual=False, stop_after_crossing=None):
    """固定步长推进。src(t) -> 源电压；默认取恒定 Vsrc（阶跃）。"""
    if src is None:
        def src(_t):
            return float(Vsrc)
    els, nn = build_netlist(topology, R, L, C, Vsrc)
    els[0]["value"] = src(0.0)
    state, _v0 = operating_point(els, nn)
    els[0]["value"] = float(Vsrc)
    nv = nn - 1
    n = nv + 1
    base = [[0.0] * n for _ in range(n)]
    for e in els:
        if e["kind"] == "R":
            g = 1.0 / e["value"]
            a, bb = e["a"], e["b"]
            if a:
                base[a - 1][a - 1] += g
            if bb:
                base[bb - 1][bb - 1] += g
            if a and bb:
                base[a - 1][bb - 1] -= g
                base[bb - 1][a - 1] -= g
    base[nv][0] += 1.0
    base[0][nv] += 1.0
    out = []
    resmax = 0.0
    for k in range(1, nsteps + 1):
        t = k * h
        A = [r[:] for r in base]
        b = [0.0] * n
        b[nv] = src(t)
        for e in els:
            kd = e["kind"]
            if kd not in ("C", "L"):
                continue
            vp, ip = state[e["name"]]
            if kd == "C":
                if method == "trap":
                    Geq = 2.0 * e["value"] / h
                    Ieq = Geq * vp + ip
                else:
                    Geq = e["value"] / h
                    Ieq = Geq * vp
            else:
                if method == "trap":
                    Geq = h / (2.0 * e["value"])
                    Ieq = -(ip + Geq * vp)
                else:
                    Geq = h / e["value"]
                    Ieq = -ip
            a, bb = e["a"], e["b"]
            if a:
                A[a - 1][a - 1] += Geq
            if bb:
                A[bb - 1][bb - 1] += Geq
            if a and bb:
                A[a - 1][bb - 1] -= Geq
                A[bb - 1][a - 1] -= Geq
            if a:
                b[a - 1] += Ieq
            if bb:
                b[bb - 1] -= Ieq
            e["_Geq"], e["_Ieq"] = Geq, Ieq
        x = gauss(A, b)
        v = [0.0] + x[:nv]
        cur = {"Vsrc": x[nv]}
        for e in els:
            kd = e["kind"]
            if kd == "R":
                cur[e["name"]] = (v[e["a"]] - v[e["b"]]) / e["value"]
            elif kd in ("C", "L"):
                ival = e["_Geq"] * (v[e["a"]] - v[e["b"]]) - e["_Ieq"]
                cur[e["name"]] = ival
                state[e["name"]] = (v[e["a"]] - v[e["b"]], ival)
        if want_residual:
            worst = 0.0
            for node in range(1, nn):
                s = 0.0
                for e in els:
                    if e["kind"] == "vsrc":
                        if e["a"] == node:
                            s += cur["Vsrc"]
                        if e["b"] == node:
                            s -= cur["Vsrc"]
                    else:
                        if e["a"] == node:
                            s += cur[e["name"]]
                        if e["b"] == node:
                            s -= cur[e["name"]]
                worst = max(worst, abs(s))
            resmax = max(resmax, worst)
        if stride and k % stride == 0:
            out.append({
                "step": k, "t_s": t, "v": v[:], "cur": cur,
                "res": None,
            })
        if stop_after_crossing is not None and k > 1:
            node = nn - 1
            if v[node] >= stop_after_crossing:
                return out, resmax
    return out, resmax


# ---------------------------------------------------------------- 解析解

def analytic(topology, R, L, C, V, t):
    """阶跃激励下的闭式解。返回 dict(v2/v3, iR, iC, iL)（v1 恒为 V）。"""
    if topology == "rc_charge":
        tau = R * C
        e = math.exp(-t / tau)
        i = (V / R) * e
        return {"v1": V, "v2": V * (1.0 - e), "v3": 0.0, "iR": i, "iC": i, "iL": 0.0}
    if topology == "rl_start":
        tau = L / R
        e = math.exp(-t / tau)
        i = (V / R) * (1.0 - e)
        return {"v1": V, "v2": V * e, "v3": 0.0, "iR": i, "iC": 0.0, "iL": i}
    zeta = (R / 2.0) * math.sqrt(C / L)
    wn = 1.0 / math.sqrt(L * C)
    wd = wn * math.sqrt(1.0 - zeta * zeta)
    al = zeta * wn
    e = math.exp(-al * t)
    vc = V * (1.0 - e * (math.cos(wd * t) + (al / wd) * math.sin(wd * t)))
    il = (V / (L * wd)) * e * math.sin(wd * t)
    return {"v1": V, "v2": V - R * il, "v3": vc, "iR": il, "iC": il, "iL": il}


def tau_of(R, C):
    return R * C


def zeta_of(R, L, C):
    return (R / 2.0) * math.sqrt(C / L)


def mp_of(zeta):
    return math.exp(-math.pi * zeta / math.sqrt(1.0 - zeta * zeta))


def tp_of(L, C, zeta):
    wn = 1.0 / math.sqrt(L * C)
    wd = wn * math.sqrt(1.0 - zeta * zeta)
    return math.pi / wd


# ---------------------------------------------------------------- τ 拟合

def tau_fit(topology, R, L, C, V, h, ratio=0.632, interp=True):
    """对 63.2% 阀值的首个穿越区间做线性插值（interp=False 时取最近步点，供对照）。"""
    thr = ratio * V
    pt, pv = 0.0, 0.0
    out, _ = simulate(topology, R, L, C, V, h, FULL_TAIL_STEPS, stride=1)
    for s in out:
        vv = s["v"][len(s["v"]) - 1]
        if vv >= thr:
            if interp:
                f = (thr - pv) / (vv - pv)
                return pt + f * h, True
            return s["t_s"], False
        pt, pv = s["t_s"], vv
    return None, interp


def nearest_step_tau(topology, R, L, C, V, h, ratio=0.632):
    """不插值：取首个越过阀值的步点，或与前一步中更接近阀值的那一个。"""
    thr = ratio * V
    pt, pv = 0.0, 0.0
    out, _ = simulate(topology, R, L, C, V, h, FULL_TAIL_STEPS, stride=1)
    for s in out:
        vv = s["v"][len(s["v"]) - 1]
        if vv >= thr:
            if abs(vv - thr) < abs(pv - thr):
                return s["t_s"]
            return pt
        pt, pv = s["t_s"], vv
    return None


# ---------------------------------------------------------------- 素材指纹

def sha256_file(path):
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def read_solver():
    with (PARAMS / "solver.json").open("r", encoding="utf-8") as fh:
        return json.load(fh)


def read_sweep():
    with (PARAMS / "sweep.csv").open("r", encoding="utf-8", newline="") as fh:
        return [r for r in csv.DictReader(fh)]


def read_stimulus():
    with (PARAMS / "stimulus.csv").open("r", encoding="utf-8", newline="") as fh:
        return [r for r in csv.DictReader(fh)]


def stimulus_source(rows):
    """分段线性激励：第 n 帧时刻 t = 0.06 ms * n，帧间线性插值。"""
    vs = [float(r["v_in_V"]) for r in rows]
    dt_ms = 0.06

    def src(t_note):
        t_ms = t_note * 1e3
        pos = t_ms / dt_ms
        i = int(math.floor(pos))
        if i < 0:
            return vs[0]
        if i >= len(vs) - 1:
            return vs[-1]
        f = pos - i
        return vs[i] * (1.0 - f) + vs[i + 1] * f

    return src


def pulse_source(V, width_s):
    def src(t):
        return float(V) if t < width_s else 0.0

    return src


def source_for(case):
    st = case["src_type"]
    if st == "pulse":
        return pulse_source(case["vsrc_v"], 3.0e-3)
    if st == "pl":
        return stimulus_source(read_stimulus())
    return None  # 阶跃：默认恒定源


# ---------------------------------------------------------------- 基线构建

def build_baseline():
    solver = read_solver()
    dt = float(solver["dt_s"])
    ratio = int(solver["dt_oracle_ratio"])
    h_fine = dt / ratio
    methods = solver["integrator"]
    cases_rows, dirty_ids = clean_cases(PARAMS / "cases.csv")
    facts = json.loads((PARAMS / "_generation_facts.json").read_text(encoding="utf-8"))

    # 交叉核对：清洗后的行数、脏行编号必须与生成端事实台账一致
    if len(cases_rows) != facts["cases"]["rows"]:
        raise CleaningError("清洗后行数 %d 与生成端事实 %d 不一致" % (len(cases_rows), facts["cases"]["rows"]))
    if sorted(dirty_ids) != sorted(facts["cases"]["dirty_case_ids"]):
        raise CleaningError("脏行编号 %s 与生成端事实 %s 不一致" % (dirty_ids, facts["cases"]["dirty_case_ids"]))
    for cid, fields in facts["cases"]["cleaned"].items():
        row = next(r for r in cases_rows if r["case_id"] == cid)
        for f, want in fields.items():
            field = {"C_uf": "c_uf", "R_ohm": "r_ohm", "Vsrc_V": "vsrc_v", "L_mh": "l_mh"}[f]
            if abs(row[field] - want) > 1e-9 * max(1.0, abs(want)):
                raise CleaningError("%s 的 %s 清洗得 %g，生成端记录为 %g" % (cid, f, row[field], want))

    cases_out = []
    for c in cases_rows:
        R, L_mh, C_uf, V = c["r_ohm"], c["l_mh"], c["c_uf"], c["vsrc_v"]
        L = L_mh * 1e-3
        C = C_uf * 1e-6
        src = source_for(c)
        nn = 3 if c["topology"] != "rlc_step" else 4
        probe_node = nn - 1
        coarse, resmax = simulate(c["topology"], R, L, C, V, dt, FULL_TAIL_STEPS, SAMPLE_STRIDE,
                                  method="trap", src=src, want_residual=True)
        fine, _ = simulate(c["topology"], R, L, C, V, h_fine, FULL_TAIL_STEPS * ratio,
                           SAMPLE_STRIDE * ratio, method="trap", src=src)
        closed_ok = (c["src_type"] == "step")
        max_rel_v = None
        if closed_ok:
            worst = 0.0
            for s in coarse:
                a = analytic(c["topology"], R, L, C, V, s["t_s"])["v%d" % probe_node]
                denom = max(abs(a), 1e-12)
                worst = max(worst, abs(s["v"][probe_node] - a) / denom)
            max_rel_v = worst
        probes = []
        for st in PROBE_STEPS:
            i = st // SAMPLE_STRIDE - 1
            sc, sf = coarse[i], fine[i]
            probes.append({
                "step": st,
                "t_s": sc["t_s"],
                "v_coarse": [round(x, 15) for x in sc["v"][1:]],
                "v_fine": [round(x, 15) for x in sf["v"][1:]],
                "cur_coarse": {k: round(vv, 15) for k, vv in sc["cur"].items() if k != "Vsrc"},
                "cur_fine": {k: round(vv, 15) for k, vv in sf["cur"].items() if k != "Vsrc"},
            })
        entry = {
            "case_id": c["case_id"],
            "topology": c["topology"],
            "src_type": c["src_type"],
            "r_ohm": R, "l_mh": L_mh, "c_uf": C_uf, "vsrc_v": V,
            "n_samples": len(coarse),
            "tau_s": (tau_of(R, C) if c["topology"] == "rc_charge" else None),
            "zeta": (zeta_of(R, L, C) if c["topology"] == "rlc_step" else None),
            "mp": (mp_of(zeta_of(R, L, C)) if c["topology"] == "rlc_step" else None),
            "tp_s": (tp_of(L, C, zeta_of(R, L, C)) if c["topology"] == "rlc_step" else None),
            "i0_a": (analytic(c["topology"], R, L, C, V, 0.0)["iR"] if closed_ok else None),
            "max_rel_err_v": max_rel_v,
            "kcl_max_a": resmax,
            "probes": probes,
        }
        if c["topology"] == "rc_charge" and c["src_type"] == "step":
            ratio_tau = float(solver["tau_threshold_ratio"])
            tf_i, _ = tau_fit("rc_charge", R, 0.0, C, V, dt, ratio=ratio_tau, interp=True)
            tf_n = nearest_step_tau("rc_charge", R, 0.0, C, V, dt, ratio=ratio_tau)
            tau_c = tau_of(R, C)
            entry.update({
                "tau_fit_s": tf_i,
                "tau_fit_rel_err": abs(tf_i - tau_c) / tau_c,
                "tau_nearest_s": tf_n,
                "tau_nearest_rel_err": abs(tf_n - tau_c) / tau_c,
                "steps_per_tau": tau_c / dt,
            })
        cases_out.append(entry)

    # ---- sweep：12 行时间常数误差表
    sweep_rows = read_sweep()
    sweep_out = []
    for i, r in enumerate(sweep_rows):
        R = float(r["r_ohm"])
        C = float(r["c_uf"]) * 1e-6
        V = float(r["vsrc_v"])
        tau_c = tau_of(R, C)
        tf, _ = tau_fit("rc_charge", R, 0.0, C, V, dt, ratio=float(solver["tau_threshold_ratio"]))
        tn = nearest_step_tau("rc_charge", R, 0.0, C, V, dt, ratio=float(solver["tau_threshold_ratio"]))
        sweep_out.append({
            "row": i + 1,
            "r_ohm": R, "c_uf": float(r["c_uf"]), "vsrc_v": V,
            "tau_closed_s": tau_c,
            "tau_fit_s": tf,
            "rel_err": abs(tf - tau_c) / tau_c,
            "tau_nearest_s": tn,
            "rel_err_nearest": abs(tn - tau_c) / tau_c,
            "steps_per_tau": tau_c / dt,
        })
    sweep_facts = facts["sweep"]
    if abs(sweep_out[0]["r_ohm"] - sweep_facts["first_r_ohm"]) > 1e-9 or \
       abs(sweep_out[-1]["r_ohm"] - sweep_facts["last_r_ohm"]) > 1e-9:
        raise CleaningError("sweep.csv 首末行电阻与生成端事实不一致")

    # ---- rlc：二阶工况闭式与数值超调
    rlc_case = next(c for c in cases_rows if c["case_id"] == "C-08")
    R8, L8, C8, V8 = rlc_case["r_ohm"], rlc_case["l_mh"] * 1e-3, rlc_case["c_uf"] * 1e-6, rlc_case["vsrc_v"]
    z8 = zeta_of(R8, L8, C8)
    sim8, _ = simulate("rlc_step", R8, L8, C8, V8, dt, FULL_TAIL_STEPS, SAMPLE_STRIDE)
    vs = [s["v"][3] for s in sim8]
    ks = [sim8[i]["t_s"] for i in range(len(vs))]
    imax = max(range(len(vs)), key=lambda i: vs[i])
    # 相邻三采样点抛物线顶点修正
    if 0 < imax < len(vs) - 1:
        y0, y1, y2 = vs[imax - 1], vs[imax], vs[imax + 1]
        denom = (y0 - 2 * y1 + y2)
        delta = 0.5 * (y0 - y2) / denom if denom != 0 else 0.0
        vpeak = y1 - 0.25 * (y0 - y2) * delta
        tpeak = ks[imax] + delta * (ks[1] - ks[0])
    else:
        vpeak, tpeak = vs[imax], ks[imax]
    rlc_out = {
        "case_id": "C-08", "r_ohm": R8, "l_mh": rlc_case["l_mh"], "c_uf": rlc_case["c_uf"], "vsrc_v": V8,
        "zeta": z8,
        "mp_closed": mp_of(z8),
        "tp_closed_s": tp_of(L8, C8, z8),
        "mp_numeric": (vpeak - V8) / V8,
        "tp_numeric_s": tpeak,
        "mp_rel_err": abs((vpeak - V8) / V8 - mp_of(z8)) / mp_of(z8),
    }

    # ---- kcl：残差与四档步长收敛阶
    h_ladder = [dt, dt / 2, dt / 4, dt / 8]
    errs = []
    ladder_steps = 480          # 1.2 ms 的名义时长，足够走过 63.2% 阀值
    for h in h_ladder:
        ratio_h = int(round(dt / h))
        o, _res = simulate("rc_charge", 1000.0, 0.0, 1e-6, 5.0, h, ladder_steps * ratio_h,
                           SAMPLE_STRIDE * ratio_h, want_residual=True)
        worst = 0.0
        for s in o:
            a = analytic("rc_charge", 1000.0, 0.0, 1e-6, 5.0, s["t_s"])["v2"]
            worst = max(worst, abs(s["v"][2] - a) / max(abs(a), 1e-12))
        errs.append(worst)
    ratios = [errs[i] / errs[i + 1] for i in range(3)]
    orders = [math.log2(errs[i] / errs[i + 1]) for i in range(3)]
    be_errs = []
    for h in (dt, dt / 2):
        o, _ = simulate("rc_charge", 1000.0, 0.0, 1e-6, 5.0, h, FULL_TAIL_STEPS, SAMPLE_STRIDE,
                        method="be")
        worst = 0.0
        for s in o:
            a = analytic("rc_charge", 1000.0, 0.0, 1e-6, 5.0, s["t_s"])["v2"]
            worst = max(worst, abs(s["v"][2] - a) / max(abs(a), 1e-12))
        be_errs.append(worst)
    ref = cases_out[0]
    kcl_out = {
        "case_id": "C-REF",
        "kcl_max_a": ref["kcl_max_a"],
        "max_rel_err_v_dt": ref["max_rel_err_v"],
        "h_ladder_s": h_ladder,
        "err_ladder": errs,
        "ratios": ratios,
        "orders": orders,
        "be_h_s": [dt, dt / 2],
        "be_err": be_errs,
        "be_order": math.log2(be_errs[0] / be_errs[1]),
    }

    meta = {
        "generator": "03_reference/tools/oracle.py",
        "method": "MNA + trapezoidal companion, consistent initial condition (t=0+ operating point)",
        "dt_s": dt,
        "oracle_h_s": h_fine,
        "dt_oracle_ratio": ratio,
        "integrator": solver["integrator"],
        "node_method": solver["node_method"],
        "sample_stride_steps": SAMPLE_STRIDE,
        "samples_per_run": FULL_TAIL_STEPS // SAMPLE_STRIDE,
        "tau_threshold_ratio": solver["tau_threshold_ratio"],
        "thresholds": {
            "kcl_tol": solver["kcl_tol"],
            "tol_vs_analytic": solver["tol_vs_analytic"],
            "tol_vs_oracle": solver["tol_vs_oracle"],
            "tau_fit_tol": solver["tau_fit_tol"],
            "order_expected": solver["order_expected"],
            "fps_floor": solver["fps_floor"],
            "step_ms_ceiling": solver["step_ms_ceiling"],
        },
        "input_sha256": {
            "cases.csv": sha256_file(PARAMS / "cases.csv"),
            "sweep.csv": sha256_file(PARAMS / "sweep.csv"),
            "stimulus.csv": sha256_file(PARAMS / "stimulus.csv"),
            "solver.json": sha256_file(PARAMS / "solver.json"),
        },
        "dirty_case_ids": dirty_ids,
        "cleaned_rows": len(cases_rows),
        "sweep_rows": len(sweep_out),
        "stimulus_frames": len(read_stimulus()),
    }
    return {"cases": cases_out, "sweep": sweep_out, "rlc": rlc_out, "kcl": kcl_out, "meta": meta}


# ---------------------------------------------------------------- 比对

def compare(a, b, path="", tol=1e-12):
    """递归比对；数值按相对误差 tol 比，结构/字符串/None 必须完全一致。"""
    diffs = []
    if isinstance(a, dict) and isinstance(b, dict):
        if set(a.keys()) != set(b.keys()):
            diffs.append("%s 键集不同：%s vs %s" % (path or "<root>", sorted(a), sorted(b)))
            return diffs
        for k in a:
            diffs += compare(a[k], b[k], "%s.%s" % (path, k), tol)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            diffs.append("%s 长度不同：%d vs %d" % (path, len(a), len(b)))
            return diffs
        for i, (x, y) in enumerate(zip(a, b)):
            diffs += compare(x, y, "%s[%d]" % (path, i), tol)
    elif isinstance(a, bool) or isinstance(b, bool) or a is None or b is None or isinstance(a, str):
        if a != b:
            diffs.append("%s 不同：%r vs %r" % (path, a, b))
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if a == b:
            pass
        else:
            scale = max(abs(a), abs(b), 1e-300)
            if abs(a - b) / scale > tol:
                diffs.append("%s 数值不同：%.17g vs %.17g（相对差 %.3e）" % (path, a, b, abs(a - b) / scale))
    else:
        if a != b:
            diffs.append("%s 不同：%r vs %r" % (path, a, b))
    return diffs


def main():
    ap = argparse.ArgumentParser(description="13583 电路仿真题包 · 独立复算与基线")
    ap.add_argument("--write", action="store_true", help="现算基线并写盘")
    ap.add_argument("--check", action="store_true", help="重算并与现有基线逐键比对")
    ap.add_argument("--print", dest="do_print", action="store_true", help="只打印关键数字")
    args = ap.parse_args()
    if not (args.write or args.check or args.do_print):
        ap.print_help()
        return 2

    base = build_baseline()
    if args.do_print or args.check:
        m = base["meta"]
        k = base["kcl"]
        print("oracle dt=%.3e s  fine h=%.3e s  samples/run=%d" % (m["dt_s"], m["oracle_h_s"], m["samples_per_run"]))
        print("C-REF  max_rel_err_v=%.4e  kcl_max=%.4e A" % (k["max_rel_err_v_dt"], k["kcl_max_a"]))
        print("order ladder errs: " + "  ".join("%.4e" % e for e in k["err_ladder"]))
        print("orders: " + "  ".join("%.4f" % o for o in k["orders"]) + "   BE order %.4f" % k["be_order"])
        s0 = base["sweep"][0]
        print("sweep row1 R=%.0f tau_fit_rel=%.3e  nearest_rel=%.3e" % (s0["r_ohm"], s0["rel_err"], s0["rel_err_nearest"]))
        r = base["rlc"]
        print("C-08 zeta=%.4f Mp_closed=%.4f%% Mp_num=%.4f%% tp_closed=%.4f ms tp_num=%.4f ms"
              % (r["zeta"], r["mp_closed"] * 100, r["mp_numeric"] * 100,
                 r["tp_closed_s"] * 1e3, r["tp_numeric_s"] * 1e3))
    if args.write:
        BASELINE.parent.mkdir(parents=True, exist_ok=True)
        BASELINE.write_text(json.dumps(base, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print("已写盘 %s" % BASELINE.relative_to(ROOT))
        print("sha256 %s" % sha256_file(BASELINE))
    if args.check:
        if not BASELINE.exists():
            print("基线文件不存在：%s" % BASELINE)
            return 1
        old = json.loads(BASELINE.read_text(encoding="utf-8"))
        diffs = compare(old, base)
        if diffs:
            print("基线不一致，共 %d 处：" % len(diffs))
            for d in diffs[:20]:
                print("  " + d)
            print("RESULT: FAIL")
            return 1
        print("基线逐键一致（%d 组键）" % len(base))
        print("RESULT: PASS")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except CleaningError as exc:
        print("素材清洗失败：%s" % exc)
        sys.exit(3)
