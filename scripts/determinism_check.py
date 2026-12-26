#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""可复算校验：种子重跑一致、指纹一致、授权原句一致、基线逐键一致、结构无空目录。

七项校验（任一不过即退出 1，并写进 evidence/determinism.txt）：
  1 种子重跑：python3 02_input/scripts/gen_inputs.py --verify 退出 0
  2 指纹一致：02_input/params 下五个文件的 sha256 与 docs/素材说明.md 里登记的指纹逐字相同
  3 授权原句：04_rubric/rubric.json 的 authorization 同时在 05_license/授权说明.md 与
                  01_requirement/原始需求.md 里逐字出现（两处一字不差）
  4 基线复算：python3 03_reference/tools/oracle.py --check 退出 0（基线逐键比对）
  5 口径检查：tsx tools/check_rubric.ts 与 tsx tools/check_requirement_map.ts 均 PASS
  6 参考稿自洽：三张 SVG 不引外链（无 http(s):// / <image / @import url）、都有 viewBox 与中文字体栈
  7 结构完整：七个顶层目录都在、无空目录、素材行数 13/13/101

产出：evidence/determinism.txt、evidence/sha256sums.txt
用法：python3 scripts/determinism_check.py
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
REF = os.path.join(PKG, "03_reference")
EVID = os.path.join(PKG, "evidence")
ENV = dict(os.environ, HOME="/home/ubuntuuser")
PARAMS = ["cases.csv", "sweep.csv", "stimulus.csv", "solver.json", "_generation_facts.json"]
TOP = ["01_requirement", "02_input", "03_reference", "04_rubric", "05_license", "docs", "evidence"]

lines, fails = [], []


def say(s=""):
    lines.append(s)
    print(s, flush=True)


def sh(cmd, cwd):
    p = subprocess.run(cmd, cwd=cwd, env=ENV, capture_output=True, text=True, timeout=1200)
    return p.returncode, (p.stdout or "") + (p.stderr or "")


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def check(no, name, ok, detail=""):
    say("%s %-6s %s%s" % ("[PASS]" if ok else "[FAIL]", no, name, ("：" + detail) if detail else ""))
    if not ok:
        fails.append("%s %s %s" % (no, name, detail))


def main():
    say("13583 题包 · 可复算校验（%s）" % time.strftime("%Y-%m-%d %H:%M:%S"))
    say("=" * 78)

    # 1 种子重跑
    rc, out = sh(["python3", "02_input/scripts/gen_inputs.py", "--verify"], PKG)
    check("C1", "种子重跑一致（gen_inputs.py --verify）", rc == 0, out.strip().split("\n")[-1][:120])

    # 2 指纹一致（与 docs/素材说明.md 登记的指纹比对）
    doc = open(os.path.join(PKG, "docs/素材说明.md"), encoding="utf-8").read()
    bad = []
    for name in PARAMS:
        actual = sha(os.path.join(PKG, "02_input/params", name))
        m = re.search(re.escape(name) + r".{0,80}?`([0-9a-f]{64})`", doc, re.S)
        if not m or m.group(1) != actual:
            bad.append("%s 实际 %s / 文档 %s" % (name, actual[:12], (m.group(1)[:12] if m else "未登记")))
    check("C2", "素材指纹与文档一致", not bad, "; ".join(bad))

    # 3 授权原句两处一字不差
    R = json.load(open(os.path.join(PKG, "04_rubric/rubric.json"), encoding="utf-8"))
    sent = R["authorization"]
    a = sent in open(os.path.join(PKG, "05_license/授权说明.md"), encoding="utf-8").read()
    b = sent in open(os.path.join(PKG, "01_requirement/原始需求.md"), encoding="utf-8").read()
    check("C3", "授权原句两处逐字一致", a and b, "05_license=%s 01_requirement=%s" % (a, b))

    # 4 基线复算
    rc, out = sh(["python3", "tools/oracle.py", "--check"], REF)
    check("C4", "基线逐键复算（oracle.py --check）", rc == 0, out.strip().split("\n")[-1][:120])

    # 5 rubric / 映射检查
    rc1, o1 = sh(["./node_modules/.bin/tsx", "tools/check_rubric.ts"], REF)
    rc2, o2 = sh(["./node_modules/.bin/tsx", "tools/check_requirement_map.ts"], REF)
    check("C5", "rubric 与需求映射机械检查", rc1 == 0 and rc2 == 0,
          "rubric=%s 映射=%s" % (o1.strip().split("\n")[-1], o2.strip().split("\n")[-1]))

    # 6 参考稿自洽
    bad = []
    for fn in ("01_仿真台.svg", "02_波形与误差表.svg", "03_768.svg"):
        p = os.path.join(PKG, "02_input/design", fn)
        if not os.path.exists(p):
            continue
        t = open(p, encoding="utf-8").read()
        # xmlns 是命名空间声明（xmlns="http://www.w3.org/2000/svg"），不是外链引用，先剥掉再判
        t_no_ns = re.sub(r'xmlns(:[a-zA-Z]+)?\s*=\s*"[^"]*"', "", t)
        if re.search(r"https?://", t_no_ns) or "<image" in t or "@import" in t:
            bad.append(fn + " 引了外链")
        if "viewBox" not in t or "Microsoft YaHei" not in t:
            bad.append(fn + " 缺 viewBox 或系统字体栈")
    svgs = [f for f in os.listdir(os.path.join(PKG, "02_input/design")) if f.endswith(".svg")]
    check("C6", "三张参考稿自洽（无外链、有 viewBox 与系统字体栈）", not bad and len(svgs) == 3,
          "%d 张 svg %s" % (len(svgs), "; ".join(bad)))

    # 7 结构完整：七目录在、无空目录、素材行数
    bad = []
    for d in TOP:
        p = os.path.join(PKG, d)
        n = sum(len(fs) for _, _, fs in os.walk(p)) if os.path.isdir(p) else 0
        if n == 0:
            bad.append(d + " 缺失或空")
    for fn, want in (("cases.csv", 13), ("sweep.csv", 13), ("stimulus.csv", 101)):
        got = sum(1 for _ in open(os.path.join(PKG, "02_input/params", fn), encoding="utf-8"))
        if got != want:
            bad.append("%s 行数 %d≠%d" % (fn, got, want))
    check("C7", "七目录无空、素材行数 13/13/101", not bad, "; ".join(bad))

    # 指纹清单（全树，排除 node_modules / dist / test-results / .git）
    skip = {"node_modules", "dist", "test-results", ".git", "playwright-report"}
    rows = []
    for root, dirs, files in os.walk(PKG):
        dirs[:] = sorted(d for d in dirs if d not in skip)
        for f in sorted(files):
            p = os.path.join(root, f)
            if f in ("sha256sums.txt", "determinism.txt", "final_verify_log.txt") or f.startswith(".pw_"):
                continue
            rows.append("%s  %s" % (sha(p), os.path.relpath(p, PKG)))
    with open(os.path.join(EVID, "sha256sums.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(rows) + "\n")

    say("=" * 78)
    say("指纹清单：evidence/sha256sums.txt（%d 个文件）" % len(rows))
    say("RESULT: %s" % ("PASS" if not fails else "FAIL"))
    for f in fails:
        say(" - " + f)
    with open(os.path.join(EVID, "determinism.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
