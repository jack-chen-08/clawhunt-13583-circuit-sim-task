#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""八个变异体（标书 8.3）：逐个打坏一处实现，跑同一套 18 条用例，看哪条断言变红。

做法（不动随包源码）：
  1. 把 13583 题包整棵树拷到临时目录（跳过 node_modules / dist / alt1 / evidence / test-results），
     node_modules 用符号链接指回原处（省 70 MB，且不改原树）。
  2. 在副本里做一处定点替换（old 必须在文件里恰好出现一次，否则直接报错，不猜）。
  3. 副本里 vite build，再跑 playwright --project=main --reporter=line。
  4. 记录：期望失败的断言（标书 8.3 表）、实际失败的用例名、耗时、退出码、是否被抓住。

产出：evidence/mutant_M1.txt … mutant_M8.txt、evidence/mutants.json

用法：python3 scripts/run_mutants.py [--only M1,M2]
"""
import argparse
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
REF = os.path.join(PKG, "03_reference")
EVID = os.path.join(PKG, "evidence")
ENV = dict(os.environ, HOME="/home/ubuntuuser")
SKIP = {"node_modules", "dist", "alt1", "evidence", "test-results", "verification-artifacts", ".git"}

# 标书 8.3 的八行 ——— 每个变异体：改了哪个文件、改了什么、期望哪个断言变红
MUTANTS = [
    dict(id="M1", file="src/integrate/trap.ts",
         old="return solveStep(ctx, state, h, 'trapezoidal', srcValue);",
         new="return solveStep(ctx, state, h, 'be', srcValue);",
         logic="梯形法退成后向欧拉，只剩一阶",
         expect=["Q3", "F4"],
         expect_note="观测阶落到 1.0、相对误差 1.3×10⁻³ > 1×10⁻⁴"),
    dict(id="M2", file="src/sample/taufit.ts",
         old="        found: true,\n        tau,",
         new="        found: true,\n        tau: nearestStepTau(samples, probe, vss, ratio),",
         logic="τ 不做插值，取最近步点",
         expect=["Q1", "F4"],
         expect_note="τ 拟合相对误差 1.25×10⁻³ > 1×10⁻³"),
    dict(id="M3", file="src/model/netlist.ts",
         old="elements.push({ kind: 'R', name: 'R1', a: 2, b: 1, value: p.r_ohm });",
         new="elements.push({ kind: 'R', name: 'R1', a: 2, b: 1, value: 1000 });",
         logic="电阻硬编码 1000 欧，不读元件值", replace_all=True,
         expect=["Q1", "Q2"],
         expect_note="τ 相对偏差 1.2×10⁻²（扫阻工况整列走样）"),
    dict(id="M4", file="src/model/mna.ts",
         old="stampG(baseA, e.a, e.b, 1 / e.value);",
         new="stampG(baseA, e.a, e.b, -1 / e.value);",
         logic="电导 stamp 符号写成 +G，KCL 符号反",
         expect=["Q2", "F4"],
         expect_note="节点电压相对偏差 4.7×10⁻¹"),
    dict(id="M5", file="src/integrate/accumulator.ts",
         old="const total = this.rem + this.scale * this.base;",
         new="const total = this.rem + this.base;",
         logic="时间缩放改成 dt 乘缩放系数（本包里等价落点：每帧步数不再随 scale 变化，帧数不成反比）",
         expect=["F2"],
         expect_note="1× 与 2× 序列帧数不再成反比"),
    dict(id="M6", file="src/sample/generator.ts",
         old="vIn.push(round4(vmax * (x / 4294967296)));",
         new="vIn.push(round4(vmax * Math.random()));",
         logic="激励改用 Math.random，丢掉固定种子（标书落点写作 stimulus.ts，本包生成器在 generator.ts，判据不变）",
         expect=["F6"],
         expect_note="同种子两次序列不同"),
    dict(id="M7", file="src/model/analytic.ts",
         old="tau: rOhm * cF,",
         new="tau: 2 * rOhm * cF,",
         logic="时间常数公式写成 τ = 2·R·C",
         expect=["Q1", "F9"],
         expect_note="误差列整列超阈（相对误差 100%）"),
    dict(id="M8", file="src/model/mna.ts",
         old="    let s = 0;\n    for (let ei = 0; ei < nl.elements.length; ei++) {\n      const e = nl.elements[ei];\n      if (e.a === k) s += cur[ei];",
         new="    let s = 0;\n    for (let ei = 0; ei < nl.elements.length - 1; ei++) {\n      const e = nl.elements[ei];\n      if (e.a === k) s += cur[ei];",
         logic="残差求和漏掉最后一条支路",
         expect=["Q3"],
         expect_note="残差 5.0×10⁻³ 安 > 1×10⁻⁹"),
]


def build_copy(dst):
    os.makedirs(dst, exist_ok=True)
    for name in os.listdir(PKG):
        if name in SKIP or name == "03_reference":
            continue
        src = os.path.join(PKG, name)
        d = os.path.join(dst, name)
        if os.path.isdir(src):
            shutil.copytree(src, d, ignore=shutil.ignore_patterns(*SKIP))
        else:
            shutil.copyfile(src, d)
    for name in os.listdir(REF):
        if name in SKIP:
            continue
        src = os.path.join(REF, name)
        d = os.path.join(dst, "03_reference", name)
        if os.path.isdir(src):
            shutil.copytree(src, d, ignore=shutil.ignore_patterns(*SKIP))
        else:
            shutil.copyfile(src, d)
    os.symlink(os.path.join(REF, "node_modules"), os.path.join(dst, "03_reference", "node_modules"))
    return os.path.join(dst, "03_reference")


def port_free(port=4173):
    """端口 4173 是否空闲 —— playwright.config 的 webServer 是 reuseExistingServer:true，
    一旦有残留 vite preview 在跑，测试会连到它、服务到「旧 dist」，变异体就等于没打。
    2026-12-26 实测踩过：capture_shots 中途崩掉留下 node 进程，M8 于是假阴性（18 passed）。"""
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", port)) != 0


def parse_pw(out):
    passed = failed = 0
    m = re.search(r"(\d+) passed", out)
    if m:
        passed = int(m.group(1))
    m = re.search(r"(\d+) failed", out)
    if m:
        failed = int(m.group(1))
    return passed, failed


def failed_ids_from_json(path):
    """从 playwright JSON 报告里取「真的失败了」的用例编号（只看 ok=false 的 spec）。"""
    try:
        j = json.load(open(path, encoding="utf-8"))
    except Exception:
        return None
    out = []

    def walk(node):
        for s in node.get("suites", []) or []:
            walk(s)
        for sp in node.get("specs", []) or []:
            if sp.get("ok") is False:
                m = re.match(r"([VFQ]\d+)\b", sp.get("title", ""))
                if m:
                    out.append(m.group(1))

    for s in j.get("suites", []) or []:
        walk(s)
    return sorted(set(out))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    os.makedirs(EVID, exist_ok=True)
    only = {s.strip() for s in a.only.split(",") if s.strip()}
    results = []
    for M in MUTANTS:
        if only and M["id"] not in only:
            continue
        t0 = time.time()
        tmp = tempfile.mkdtemp(prefix="m13583_%s_" % M["id"])
        try:
            ref = build_copy(tmp)
            target = os.path.join(ref, M["file"])
            src = open(target, encoding="utf-8").read()
            n = src.count(M["old"])
            if n == 0 or (n > 1 and not M.get("replace_all")):
                raise SystemExit("变异 %s 的 old 在 %s 里出现 %d 次，拒绝猜" % (M["id"], M["file"], n))
            open(target, "w", encoding="utf-8").write(src.replace(M["old"], M["new"]))
            pr = subprocess.run(["./node_modules/.bin/vite", "build"], cwd=ref, env=ENV,
                                capture_output=True, text=True, timeout=600)
            if pr.returncode != 0:
                raise SystemExit("变异 %s 构建失败：%s" % (M["id"], pr.stdout[-500:] + pr.stderr[-500:]))
            if not port_free():
                raise SystemExit(
                    "变异 %s：端口 4173 已被占用（残留 vite preview 会让 reuseExistingServer 复用旧 dist，"
                    "测到的不是变异后的构建）；先 kill 掉再跑" % M["id"])
            jpath = os.path.join(EVID, ".pw_%s.json" % M["id"])
            env2 = dict(ENV, PLAYWRIGHT_JSON_OUTPUT_NAME=jpath)
            pt = subprocess.run(["./node_modules/.bin/playwright", "test", "--project=main",
                                 "--reporter=line,json"], cwd=ref, env=env2,
                                capture_output=True, text=True, timeout=1800)
            out = (pt.stdout or "") + (pt.stderr or "")
            passed, failed = parse_pw(out)
            ids = failed_ids_from_json(jpath)
            if ids is None:
                raise SystemExit("变异 %s：JSON 报告解析失败" % M["id"])
            if os.path.exists(jpath):
                os.remove(jpath)
            secs = round(time.time() - t0, 1)
            caught_ids = [i for i in M["expect"] if i in ids]
            rec = dict(
                id=M["id"], mutated_file="03_reference/" + M["file"], mutated_logic=M["logic"],
                mutation={"old": M["old"], "new": M["new"]},
                expected_failed_checks=M["expect"], expect_note=M["expect_note"],
                actually_failed_ids=ids, caught_expected=[*caught_ids],
                caught=len(caught_ids) > 0, passed=passed, failed=failed,
                seconds=secs, exit_code=pt.returncode,
                command="cd <临时副本>/03_reference && ./node_modules/.bin/vite build && ./node_modules/.bin/playwright test --project=main --reporter=line",
                log="evidence/mutant_%s.txt" % M["id"],
            )
            results.append(rec)
            with open(os.path.join(EVID, "mutant_%s.txt" % M["id"]), "w", encoding="utf-8") as f:
                f.write("变异体 %s · %s\n" % (M["id"], M["logic"]))
                f.write("落点：%s\n" % rec["mutated_file"])
                f.write("替换：%s\n  → %s\n\n" % (M["old"].replace("\n", "⏎"), M["new"].replace("\n", "⏎")))
                f.write("期望（标书 8.3）：%s 变红（%s）\n" % ("、".join(M["expect"]), M["expect_note"]))
                f.write("实测：%d passed / %d failed，失败用例 %s，命中期望 %s，耗时 %.1f 秒，退出码 %d\n\n"
                        % (passed, failed, ",".join(ids) or "无", ",".join(caught_ids) or "无", secs, pt.returncode))
                f.write("---- 构建输出（尾 20 行） ----\n" + "\n".join((pr.stdout or "").strip().split("\n")[-20:]) + "\n\n")
                f.write("---- 用例输出 ----\n" + out)
            print("%s：%s → failed=%d ids=%s caught=%s（%.1f s）"
                  % (M["id"], M["file"], failed, ",".join(ids) or "-", ",".join(caught_ids) or "无", secs), flush=True)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    out_path = os.path.join(EVID, "mutants.json")
    # --only 重跑时与已有记录合并（按 id 覆盖），保证文件里始终是 8 个变异体的全集
    merged = {}
    if os.path.exists(out_path) and only:
        try:
            for r in json.load(open(out_path, encoding="utf-8")).get("mutants", []):
                merged[r["id"]] = r
        except Exception:
            merged = {}
    for r in results:
        merged[r["id"]] = r
    results = [merged[k] for k in sorted(merged)]
    json.dump(dict(task_id="13583", generated_by="scripts/run_mutants.py",
                   generated_at=time.strftime("%Y-%m-%d %H:%M:%S"), mutants=results),
              open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("\nWROTE evidence/mutants.json（%d 个变异体，被抓住 %d 个）"
          % (len(results), sum(1 for r in results if r["caught"])))
    print("RESULT: %s" % ("PASS" if all(r["caught"] for r in results) else "FAIL"))
    return 0 if all(r["caught"] for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
