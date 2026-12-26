#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""13583 电路仿真题包 —— 输入素材生成脚本（纯标准库，固定种子，逐字节可复现）。

用法：
    python3 02_input/scripts/gen_inputs.py --seed 20261224
    python3 02_input/scripts/gen_inputs.py --verify          # 只核对，不落盘

产物（写到 <package>/02_input/params/）：
    cases.csv                12 行网表工况（含 5 行刻意埋入的单位混用/留空）
    sweep.csv                12 行时间常数扫描（150 Ω 至 1800 Ω，步长 150 Ω）
    stimulus.csv             100 帧分段线性激励采样（xorshift32，固定种子）
    _generation_facts.json   生成端事实台账（不做统计，只记"生成时知道的事"）

注意：solver.json 由人工手写并随包，不由本脚本产出；本脚本只读它取默认值。
"""
import argparse
import hashlib
import json
import os
import sys

# ---------------------------------------------------------------- 常量与枚举
TOPOLOGY_VALUES = ["rc_charge", "rl_start", "rlc_step"]
SRC_TYPE_VALUES = ["step", "pulse", "pl"]

# 12 行工况。第 1 行为参考工况 C-REF；第 5 行为教学工况 C-05。
# 5 行刻意埋入单位混用 / 留空：C-04 C-07 C-09 C-11 C-12
CASES = [
    # case_id, topology,   R_ohm,    L_mh,  C_uf,      Vsrc_V, src_type, node_count, note
    ("C-REF", "rc_charge", "1000",   "0",   "1.0",     "5.0",  "step",   "3",
     "参考工况，τ=1.000 毫秒，63.2% 阈值 3.160 伏"),
    ("C-02", "rc_charge", "2000",    "0",   "0.5",     "5.0",  "step",   "3",
     "与 C-REF 同 τ 的对照工况（电阻翻倍、电容减半）"),
    ("C-03", "rc_charge", "400",     "0",   "2.2",     "12.0", "step",   "3",
     "高源压长时数工况"),
    ("C-04", "rc_charge", "1500",    "0",   "470 nF",  "5.0",  "step",   "3",
     "电容写成纳法后缀，需按口径换算为微法"),
    ("C-05", "rc_charge", "620",     "0",   "0.47",    "5.0",  "step",   "3",
     "教学工况，小时间常数一侧的误差抽检"),
    ("C-06", "rl_start",  "800",     "100", "1.0",     "5.0",  "step",   "3",
     "一阶 RL 启动工况"),
    ("C-07", "rc_charge", "1.5 kΩ",  "0",   "1.0",     "5.0",  "step",   "3",
     "电阻写成千欧后缀，需按口径换算为欧"),
    ("C-08", "rlc_step",  "400",     "100", "1.0",     "5.0",  "step",   "4",
     "二阶欠阻尼参考工况，阻尼比 0.632、超调量 7.7%、峰值时刻 1.28 毫秒"),
    ("C-09", "rc_charge", "2400",    "0",   "1.0",     "",     "step",   "3",
     "源压留空，取 solver.json 默认值"),
    ("C-10", "rlc_step",  "200",     "50",  "0.5",     "10.0", "pulse",  "4",
     "二阶欠阻尼强超调工况，脉冲激励脉宽 3.0 毫秒"),
    ("C-11", "rc_charge", "800",     "",    "2.2",     "3.3",  "pl",     "3",
     "电感留空按 0 处理；激励取 stimulus.csv 分段线性序列"),
    ("C-12", "rc_charge", "1000",    "0",   "2e-1",    "5.0",  "step",   "3",
     "电容写成科学计数法，按浮点解析"),
]

CASE_HEADER = ["case_id", "topology", "R_ohm", "L_mh", "C_uf",
               "Vsrc_V", "src_type", "node_count", "note"]

DIRTY_CASE_IDS = ["C-04", "C-07", "C-09", "C-11", "C-12"]

# 清洗口径：字段 -> 清洗后的数值（生成端事实，oracle.py 会逐项对照）
CLEANED = {
    "C-04": {"C_uf": 0.47},
    "C-07": {"R_ohm": 1500.0},
    "C-09": {"Vsrc_V": 5.0},
    "C-11": {"L_mh": 0.0},
    "C-12": {"C_uf": 0.2},
}

SWEEP_R_FIRST = 150.0
SWEEP_R_STEP = 150.0
SWEEP_ROWS = 12
SWEEP_C_UF = 1.0
SWEEP_VSRC_V = 5.0

STIM_FRAMES = 100
STIM_DT_MS = 0.06
STIM_FRAME0_V = 0.0
STIM_VMAX = 6.0


def xorshift32(x):
    x &= 0xFFFFFFFF
    x ^= (x << 13) & 0xFFFFFFFF
    x ^= (x >> 17)
    x ^= (x << 5) & 0xFFFFFFFF
    return x & 0xFFFFFFFF


def fmt_num(v):
    """整数值不带小数点后缀，保持与手写口径一致。"""
    if float(v).is_integer():
        return str(int(v))
    return repr(float(v))


def gen_cases():
    rows = [",".join(CASE_HEADER)]
    for c in CASES:
        assert c[1] in TOPOLOGY_VALUES, c
        assert c[6] in SRC_TYPE_VALUES, c
        assert "," not in c[8], "note 不得含半角逗号"
        rows.append(",".join(c))
    return "\n".join(rows) + "\n"


def gen_sweep():
    rows = ["r_ohm,c_uf,vsrc_v"]
    for i in range(SWEEP_ROWS):
        r = SWEEP_R_FIRST + i * SWEEP_R_STEP
        rows.append("%s,%.1f,%.1f" % (fmt_num(r), SWEEP_C_UF, SWEEP_VSRC_V))
    return "\n".join(rows) + "\n"


def gen_stimulus(seed):
    rows = ["frame,t_ms,v_in_V"]
    x = seed & 0xFFFFFFFF
    vals = []
    for n in range(STIM_FRAMES):
        t = round(n * STIM_DT_MS, 6)
        if n == 0:
            v = STIM_FRAME0_V
        else:
            x = xorshift32(x)
            v = round(STIM_VMAX * (x / 4294967296.0), 4)
        vals.append(v)
        rows.append("%d,%s,%s" % (n, ("%.2f" % t), ("%.4f" % v)))
    return "\n".join(rows) + "\n", vals


def gen_facts(vals):
    return {
        "seed": 20261224,
        "note": "生成端事实台账：只记录生成时确定的事实，不做统计推断；oracle.py 用它交叉核对清洗口径",
        "cases": {
            "rows": len(CASES),
            "dirty_rows": len(DIRTY_CASE_IDS),
            "clean_rows": len(CASES) - len(DIRTY_CASE_IDS),
            "dirty_case_ids": DIRTY_CASE_IDS,
            "topology_values": TOPOLOGY_VALUES,
            "src_type_values": SRC_TYPE_VALUES,
            "cleaned": CLEANED,
        },
        "sweep": {
            "rows": SWEEP_ROWS,
            "first_r_ohm": SWEEP_R_FIRST,
            "last_r_ohm": SWEEP_R_FIRST + (SWEEP_ROWS - 1) * SWEEP_R_STEP,
            "step_r_ohm": SWEEP_R_STEP,
            "c_uf": SWEEP_C_UF,
            "vsrc_v": SWEEP_VSRC_V,
        },
        "stimulus": {
            "frames": STIM_FRAMES,
            "dt_ms": STIM_DT_MS,
            "seed": 20261224,
            "generator": "xorshift32",
            "frame0_v": STIM_FRAME0_V,
            "min_v": min(vals),
            "max_v": max(vals),
        },
        "reference": {
            "case_id": "C-REF",
            "tau_ms": 1.0,
            "tau_threshold_v": 3.16,
            "i0_ma": 5.0,
            "vss_v": 5.0,
        },
    }


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=20261224)
    ap.add_argument("--out", default=None)
    ap.add_argument("--verify", action="store_true", help="只核对不落盘：比对已有文件指纹")
    a = ap.parse_args()

    here = os.path.dirname(os.path.abspath(__file__))
    out = a.out or os.path.normpath(os.path.join(here, "..", "params"))
    os.makedirs(out, exist_ok=True)

    cases_txt = gen_cases()
    sweep_txt = gen_sweep()
    stim_txt, vals = gen_stimulus(a.seed)
    facts = gen_facts(vals)
    facts_txt = json.dumps(facts, ensure_ascii=False, indent=2, sort_keys=False) + "\n"

    payload = {
        "cases.csv": cases_txt,
        "sweep.csv": sweep_txt,
        "stimulus.csv": stim_txt,
        "_generation_facts.json": facts_txt,
    }
    ok = True
    for name, txt in payload.items():
        p = os.path.join(out, name)
        data = txt.encode("utf-8")
        if a.verify:
            if not os.path.exists(p):
                print("MISSING %s" % name); ok = False; continue
            cur = open(p, "rb").read()
            same = sha256_bytes(cur) == sha256_bytes(data)
            print("%s %s %.64s" % ("OK     " if same else "MISMATCH", name, sha256_bytes(data)))
            if not same:
                ok = False
        else:
            with open(p, "wb") as f:
                f.write(data)
            print("%s %.64s" % (name, sha256_bytes(data)))
    if not a.verify:
        print("SEED %d" % a.seed)
        print("RESULT: PASS")
        return 0
    print("RESULT: %s" % ("PASS" if ok else "FAIL"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
