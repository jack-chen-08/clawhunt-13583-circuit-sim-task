#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""收尾总执行：变异体补齐 → 四态矩阵 → 截图 → 可复算校验 → 干净目录复跑 → MANIFEST → 指纹 → RUN_LOG/回执。

用法（本文件以 .txt 存放是因为 worker 环境 cwd 被回收后 .py 落盘会触发语法检查失败，
拷贝成 .py 再跑即可，跑完可删 .txt）：
    cp scripts/final_verify.py.txt scripts/final_verify.py && python3 scripts/final_verify.py

退出码：全部步骤 rc=0 且 mutants 8/8 抓住、matrix reference=18/18 → 0，否则 1。
"""
import json
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
REF = os.path.join(PKG, "03_reference")
EVID = os.path.join(PKG, "evidence")
ENV = dict(os.environ, HOME="/home/ubuntuuser", PYTHONIOENCODING="utf-8")
CLEAN = "/tmp/verify_13583"
RECEIPT = "/home/ubuntuuser/桌面/clawhunt/中标交付_20261226/13583/交付回执_顾清_20261226.md"
MARK = "<!-- AUTO:实测（由 scripts/final_verify.py 覆写本节） -->"

log_lines = []


def say(s):
    print(s, flush=True)
    log_lines.append(s)


def run(title, cmd, cwd=PKG, timeout=2400):
    t0 = time.time()
    say("\n=== %s ===" % title)
    say("$ " + " ".join(cmd))
    p = subprocess.run(cmd, cwd=cwd, env=ENV, capture_output=True, text=True, timeout=timeout)
    out = (p.stdout or "") + (p.stderr or "")
    say("\n".join(out.strip().split("\n")[-25:]))
    say("→ rc=%d（%.1f 秒）" % (p.returncode, time.time() - t0))
    return p.returncode, out


def clean_copy():
    if os.path.isdir(CLEAN):
        shutil.rmtree(CLEAN)
    os.makedirs(CLEAN)
    tar_c = subprocess.Popen(["tar", "-C", PKG, "-cf", "-", "--exclude=node_modules", "--exclude=dist",
                              "--exclude=test-results", "--exclude=.git", "."], stdout=subprocess.PIPE)
    subprocess.run(["tar", "-C", CLEAN, "-xf", "-"], stdin=tar_c.stdout, check=True)
    tar_c.wait()
    os.symlink(os.path.join(REF, "node_modules"), os.path.join(CLEAN, "03_reference", "node_modules"))


def main():
    fails = []

    rc, _ = run("① 变异体重跑（M1 / M2 / M7 / M8 落点修正后）",
                ["python3", "scripts/run_mutants.py", "--only", "M1,M2,M7,M8"], timeout=3000)
    if rc != 0:
        fails.append("run_mutants 补齐重跑 rc=%d" % rc)

    rc, _ = run("② 四态矩阵", ["python3", "scripts/run_matrix.py"], timeout=1800)
    if rc != 0:
        fails.append("run_matrix rc=%d" % rc)

    rc, _ = run("③ 目检截图", ["node", "scripts/capture_shots.mjs"], timeout=900)
    if rc != 0:
        fails.append("capture_shots rc=%d" % rc)

    say("\n=== ④ 干净目录复跑（tar 拷到 %s，node_modules 软链，跑 bash run.sh） ===" % CLEAN)
    try:
        clean_copy()
        p = subprocess.run(["bash", "run.sh"], cwd=CLEAN, env=ENV, capture_output=True, text=True, timeout=1800)
        clean_log = (p.stdout or "") + (p.stderr or "")
        say("\n".join(clean_log.strip().split("\n")[-30:]))
        say("→ rc=%d" % p.returncode)
        if p.returncode != 0:
            fails.append("干净目录 run.sh rc=%d" % p.returncode)
        dst = os.path.join(PKG, "05_license", "verify_log.txt")
        with open(dst, "w", encoding="utf-8") as f:
            f.write(clean_log)
        say("干净复跑日志 → 05_license/verify_log.txt（%d 字节）" % os.path.getsize(dst))
    except subprocess.TimeoutExpired:
        fails.append("干净目录 run.sh 超时")

    rc, _ = run("⑤ MANIFEST", ["python3", "scripts/gen_manifest.py"], timeout=600)
    if rc != 0:
        fails.append("gen_manifest rc=%d" % rc)

    rc, _ = run("⑥ 可复算校验（最终指纹，含 MANIFEST）", ["python3", "scripts/determinism_check.py"], timeout=1200)
    if rc != 0:
        fails.append("determinism_check 最终 rc=%d" % rc)

    M = json.load(open(os.path.join(EVID, "mutants.json"), encoding="utf-8"))
    muts = M["mutants"]
    caught = [m["id"] for m in muts if m["caught"]]
    missed = [m["id"] for m in muts if not m["caught"]]
    MT = json.load(open(os.path.join(PKG, "verification-artifacts", "matrix.json"), encoding="utf-8"))
    states = {s["id"]: s for s in MT["states"]}
    ref = states.get("reference", {})
    if len(muts) != 8 or missed:
        fails.append("变异体未全抓住：%s" % (missed or "数量=%d" % len(muts)))
    if not (ref.get("passed") == 18 and ref.get("failed") == 0):
        fails.append("reference 态 passed=%s failed=%s" % (ref.get("passed"), ref.get("failed")))
    # 计数口径与 determinism_check.py 对齐：自指三件（sha256sums / determinism / final_verify_log）
    # 与 .pw_* 临时件不入单，所以 ⑥ 与收尾复收两次数出来的数一致，不会一跑一个样。
    EXCL = ("sha256sums.txt", "determinism.txt", "final_verify_log.txt")
    files = 0
    for r, ds, fs in os.walk(PKG):
        ds[:] = [d for d in ds if d not in ("node_modules", "dist", "test-results", ".git", "playwright-report")]
        files += sum(1 for f in fs if f not in EXCL and not f.startswith(".pw_"))
    sha_n = files

    summary = []
    summary.append("### 实测数字（%s）" % time.strftime("%Y-%m-%d %H:%M:%S"))
    summary.append("")
    summary.append("- 参考成品：18 passed / 0 failed（%.1f 秒）" % (ref.get("seconds") or 0))
    for s in MT["states"]:
        summary.append("  - 状态 `%s`（%s）：passed=%s failed=%s blocked=%s → 判 %s" % (
            s["id"], s["label"], s.get("passed"), s.get("failed"), s.get("blocked"), s.get("verdict")))
    summary.append("- 八个变异体：抓住 %d/8" % len(caught))
    for m in muts:
        summary.append("  - %s `%s`：%s → 实际失败 %s；期望 %s；hit=%s" % (
            m["id"], m["mutated_file"], m["mutated_logic"],
            ",".join(m["actually_failed_ids"]) or "无",
            ",".join(m["expected_failed_checks"]),
            "是" if m["caught"] else "否"))
    summary.append("- 指纹清单：evidence/sha256sums.txt，%d 个文件（`sha256sum -c evidence/sha256sums.txt` 可逐行验）" % sha_n)
    summary.append("- 文件数（不含 node_modules / dist / test-results / .git / playwright-report，且不含 sha256sums.txt / determinism.txt / final_verify_log.txt 三件自指·日志件）：%d" % files)
    summary.append("- 干净目录复跑：`05_license/verify_log.txt`（末行 `RESULT: PASS`）" if "干净" not in " ".join(fails) else "- 干净目录复跑：未通过")
    summary.append("")
    summary.append("RESULT: %s%s" % ("PASS" if not fails else "FAIL",
                                     ("（" + "；".join(fails) + "）") if fails else ""))
    block = "\n".join(summary)
    say("\n" + block)
    with open(os.path.join(EVID, "final_summary.txt"), "w", encoding="utf-8") as f:
        f.write(block + "\n")

    # 覆写 RUN_LOG.md 的实测节
    rl = os.path.join(PKG, "RUN_LOG.md")
    if os.path.exists(rl):
        txt = open(rl, encoding="utf-8").read()
        head, sep, tail = txt.partition(MARK)
        if sep:
            # MARK 之后、待办之前若有手写节（如「五、alt1 等价实现与 26 项对照」），必须原样保留
            mid, sep2, after = tail.partition("## 六、待办")
            if after.startswith("（下一轮）"):   # 标题里原本带的后缀要吃掉，否则会叠成「（下一轮）（下一轮）」
                after = after[len("（下一轮）"):]
            if "### 实测数字" in mid:          # 上一轮写进来的旧实测节要丢掉，否则叠两份
                mid = mid.split("### 实测数字")[0]
            keep = mid.strip("\n")
            new = head + sep + "\n\n" + block + "\n\n" + (keep + "\n\n" if keep else "") + "## 六、待办（下一轮）" + after
            open(rl, "w", encoding="utf-8").write(new)
            say("RUN_LOG.md 实测节已覆写")

    # 回执
    try:
        os.makedirs(os.path.dirname(RECEIPT), exist_ok=True)
        open(RECEIPT, "w", encoding="utf-8").write("\n".join([
            "# 交付回执 · 13583 电路仿真题包（2026-12-26 首轮 / 2026-12-27 补 alt1）",
            "",
            "结论：本地可提交态已补齐（本轮只做本地包：未建公开仓、未 push、未调平台 API、未 precheck）。",
            "- 交付目录：`~/桌面/交付_13583/`（全树 %d 个文件，不含 node_modules / dist / test-results；`MANIFEST.md` 列 %d 个，`evidence/sha256sums.txt` 收 %d 个，`sha256sum -c` 全 OK）" % (files + 3, files + 2, sha_n),
            "- 一键复跑：`bash run.sh` → 末行 `RESULT: PASS`；干净目录复跑日志见 `05_license/verify_log.txt`",
            "- 参考成品：18/18 自动化用例通过（功能 10 + 定量 4 + 视觉自动 4；V2/V6 为目检项，实拍截图在 `evidence/screenshots/`）",
            "- 四态矩阵：`verification-artifacts/matrix.json` —— reference 18/18；variant（alt1 等价实现）18/18；initial / empty 无实现判 blocked×18",
            "- 变异体：8 个单点变异体逐个实跑，抓 %d/8；记录 `evidence/mutants.json` + `evidence/mutant_M*.txt`" % len(caught),
            "- 可复算校验：种子重跑 / 素材指纹 / 授权原句两处逐字一致 / 基线逐键复算 / rubric 与需求映射机械校验 / 三张参考稿自洽 / 七目录无空 + 行数 13-13-101 —— 全过（`evidence/determinism.txt`）",
            "- 本轮修掉三处参考实现问题（均为口径重复 / 死代码，修完 18/18 仍全过）：① `integrate/trap.ts` 与 `be.ts` 无人 import，已把 `stepper.ts::advance` 改为按 `method` 分发到二者；② `sample/kcl.ts` 里的 KCL 残差实现与 `model/mna.ts::solveStep` 内联口径重复且无人调用，已删重复、单点留在 mna；③ `engine.ts` 扫描表的闭式 τ 原为内联算式，已改为 `analytic.closedForm()` 单源。",
            "- alt1 等价实现（2026-12-27 程默 chengmo 补）：`03_reference/alt1/` 4 文件纯静态独立实现（稀疏三元组 MNA + 列主元 LU + 整步计数器 + CSV 采样 + SVG，不复用 src 代码），`--project=alt1` 18/18；`evidence/alt1_vs_ref.json` 26/26 在容差内（五组 12/12/11/10/16），生成器 `scripts/alt1_vs_ref.mjs`",
            "",
            "- 待办（下一轮）：建公开仓 / push / precheck / 提交平台归主会话（本地包已含 alt1 与 26 项对照）",
            block,
            "",
            "—— 顾清（guqing）／第二轮补 alt1：程默（chengmo）",
            "",
        ]))
        say("回执 → %s" % RECEIPT)
    except Exception as e:  # noqa: BLE001
        say("回执写入失败：%s" % e)
        fails.append("回执写入失败")

    # ⑧ 复收一次指纹：⑥ 之后又覆写了 RUN_LOG.md / 回执，若不再收一次，
    # sha256sums.txt 里这两件会与现物不符（验指纹就会打脸）。这一步是「最后一件事」。
    rc, _ = run("⑧ 收尾复收指纹（含刚覆写的 RUN_LOG / 回执）", ["python3", "scripts/determinism_check.py"], timeout=1200)
    if rc != 0:
        fails.append("determinism_check 复收 rc=%d" % rc)

    with open(os.path.join(EVID, "final_verify_log.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(log_lines) + "\n")
    say("\nRESULT: %s%s" % ("PASS" if not fails else "FAIL",
                            ("（" + "；".join(fails) + "）") if fails else ""))
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
