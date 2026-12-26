#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""四态矩阵：reference / variant / initial / empty 四个状态各跑一遍，出机器可读结论。

  reference  随包参考成品（03_reference，--project=main）      → 逐条可判，18 条用例实测
  variant    等价实现（03_reference/alt1，--project=alt1）      → 同一套 18 条用例实测
  initial    只有页面骨架、没有求解器（无 window.__sim 契约）   → 判定为不可判（blocked×18）
  empty      空目录提交（连 index.html 都没有）                 → 判定为不可判（blocked×18）

产出：
  verification-artifacts/matrix.json   机器可读四态矩阵
  evidence/reference_run.txt           参考成品整段用例输出
  evidence/variant_run.txt             等价实现整段用例输出
  evidence/initial_run.txt             骨架态契约探针输出
  evidence/empty_run.txt               空态契约探针输出

用法：python3 scripts/run_matrix.py [--skip-variant]
"""
import argparse
import functools
import http.server
import json
import os
import re
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
REF = os.path.join(PKG, "03_reference")
EVID = os.path.join(PKG, "evidence")
ART = os.path.join(PKG, "verification-artifacts")
ENV = dict(os.environ, HOME="/home/ubuntuuser")

SKELETON = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>13583 · initial（骨架态）</title>
<style>body{margin:0;background:#fbfaf6;font-family:system-ui,'Microsoft YaHei',sans-serif}#panel{width:320px}</style></head>
<body>
<div id="panel"><h1>参数面板</h1>
  <label>电阻 R <input id="sl-r" type="range" min="200" max="2400" step="10" value="1000"></label>
  <label>电容 C <input id="sl-c" type="range" min="0.1" max="2.2" step="0.1" value="1.0"></label>
  <label>电感 L <input id="sl-l" type="range" min="0" max="200" step="1" value="0"></label>
  <label>源电压 V <input id="sl-v" type="range" min="1" max="12" step="0.1" value="5.0"></label>
</div>
<canvas id="wave" width="960" height="540"></canvas>
<table><tbody id="errtable-body"></tbody></table>
<table><tbody id="compare-body"></tbody></table>
<!-- 骨架态：没有求解器脚本，window.__sim 不存在 -->
</body></html>
"""


def run(cmd, cwd, log_path=None, timeout=1800):
    t0 = time.time()
    p = subprocess.run(cmd, cwd=cwd, env=ENV, capture_output=True, text=True, timeout=timeout)
    out = (p.stdout or "") + (p.stderr or "")
    secs = round(time.time() - t0, 1)
    if log_path:
        os.makedirs(os.path.dirname(log_path), exist_ok=True)
        with open(log_path, "w", encoding="utf-8") as f:
            f.write("$ cd %s && %s\n" % (cwd, " ".join(cmd)))
            f.write("（HOME=/home/ubuntuuser，退出码 %d，耗时 %.1f 秒）\n\n" % (p.returncode, secs))
            f.write(out)
    return p.returncode, out, secs


def parse_pw(out):
    """从 Playwright line reporter 输出里取 passed / failed 计数。"""
    passed = failed = 0
    m = re.search(r"(\d+) passed", out)
    if m:
        passed = int(m.group(1))
    m = re.search(r"(\d+) failed", out)
    if m:
        failed = int(m.group(1))
    return passed, failed


def failed_ids_from_json(path):
    """只看 ok=false 的 spec，取用例编号（V1/F3/Q2 …）。"""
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


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class ReuseServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def serve(dirpath, port):
    handler = functools.partial(QuietHandler, directory=dirpath)
    srv = ReuseServer(("127.0.0.1", port), handler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv


def probe(url, log_path):
    rc, out, secs = run(["node", "tools/probe_state.mjs", url], cwd=REF, log_path=log_path, timeout=180)
    try:
        j = json.loads(out[out.index("{"):out.rindex("}") + 1])
    except Exception:
        j = {"ready": False, "contracts": {"exists": False}, "page_errors": ["probe 输出非 JSON"]}
    return rc, j, secs


def case_ids_from_tests():
    """18 条用例标题，从 tests/*.spec.ts 里读，避免手抄。"""
    ids = []
    for fn in ("tests/visual.spec.ts", "tests/functional.spec.ts", "tests/quantitative.spec.ts"):
        p = os.path.join(REF, fn)
        if not os.path.exists(p):
            continue
        for line in open(p, encoding="utf-8"):
            m = re.match(r"\s*test(?:\.only)?\(\s*'([VFQ]\d+)\b", line)
            if m:
                ids.append(m.group(1))
    return ids


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-variant", action="store_true")
    a = ap.parse_args()
    os.makedirs(EVID, exist_ok=True)
    os.makedirs(ART, exist_ok=True)

    ids = case_ids_from_tests()
    states = []

    # ── 1. reference ────────────────────────────────────────────────
    print("[1/4] reference：playwright --project=main …", flush=True)
    jp = os.path.join(EVID, ".pw_reference.json")
    ENV_JSON = dict(ENV, PLAYWRIGHT_JSON_OUTPUT_NAME=jp)
    t0 = time.time()
    p = subprocess.run(["./node_modules/.bin/playwright", "test", "--project=main", "--reporter=line,json"],
                       cwd=REF, env=ENV_JSON, capture_output=True, text=True, timeout=1800)
    out = (p.stdout or "") + (p.stderr or "")
    secs = round(time.time() - t0, 1)
    rc = p.returncode
    with open(os.path.join(EVID, "reference_run.txt"), "w", encoding="utf-8") as f:
        f.write("$ cd 03_reference && ./node_modules/.bin/playwright test --project=main --reporter=line\n")
        f.write("（HOME=/home/ubuntuuser，退出码 %d，耗时 %.1f 秒）\n\n" % (rc, secs))
        f.write(out)
    passed, failed = parse_pw(out)
    fails = [(None, i) for i in (failed_ids_from_json(jp) or [])]
    if os.path.exists(jp):
        os.remove(jp)
    states.append(dict(
        id="reference", label="参考成品（03_reference）", verdict="达标" if (rc == 0 and passed == 18 and failed == 0) else "不达标",
        how="cd 03_reference && ./node_modules/.bin/playwright test --project=main --reporter=line",
        exit_code=rc, seconds=secs, cases=18, passed=passed, failed=failed,
        blocked=0, judged=True, failing_cases=[f[1] for f in fails][:18],
        log="evidence/reference_run.txt",
        note="18 条用例逐条对应 rubric 的 18 个自动化条目（V1、V3、V4、V5、F1–F10、Q1–Q4；V2、V6 为目检项）"))
    print("      → %d passed / %d failed（%.1f s）" % (passed, failed, secs), flush=True)

    # ── 2. variant ──────────────────────────────────────────────────
    alt1 = os.path.join(REF, "alt1")
    alt1_files = [f for f in os.listdir(alt1) if not f.startswith(".")] if os.path.isdir(alt1) else []
    if a.skip_variant:
        states.append(dict(id="variant", label="等价实现（alt1）", verdict="未跑（--skip-variant）", cases=18,
                           passed=0, failed=0, blocked=18, judged=False, log="", note="本轮跳过"))
    elif not alt1_files:
        with open(os.path.join(EVID, "variant_run.txt"), "w", encoding="utf-8") as f:
            f.write("variant（等价实现 alt1）状态：**目录为空，实现未交付**\n\n")
            f.write("本状态未跑用例：03_reference/alt1/ 下无任何文件，--project=alt1 的 baseURL /alt1/ 无页面可加载。\n")
            f.write("结论：18 条用例对 variant 判 blocked（不可判），不判 pass；等价实现与 26 项比对列为待办。\n")
        states.append(dict(id="variant", label="等价实现（alt1）", verdict="未交付（目录为空）", how="—",
                           exit_code=None, seconds=0.0, cases=18, passed=0, failed=0, blocked=18,
                           judged=False, failing_cases=[], log="evidence/variant_run.txt",
                           note="alt1/ 目录为空；等价实现与 26 项比对为待办项，见 RUN_LOG.md"))
        print("      → alt1/ 目录为空：判 blocked×18（未交付）", flush=True)
    else:
        jp = os.path.join(EVID, ".pw_variant.json")
        ENV_JSON = dict(ENV, PLAYWRIGHT_JSON_OUTPUT_NAME=jp)
        t0 = time.time()
        p = subprocess.run(["./node_modules/.bin/playwright", "test", "--project=alt1", "--reporter=line,json"],
                           cwd=REF, env=ENV_JSON, capture_output=True, text=True, timeout=1800)
        out = (p.stdout or "") + (p.stderr or "")
        secs = round(time.time() - t0, 1)
        rc = p.returncode
        with open(os.path.join(EVID, "variant_run.txt"), "w", encoding="utf-8") as f:
            f.write("$ cd 03_reference && ./node_modules/.bin/playwright test --project=alt1 --reporter=line\n")
            f.write("（HOME=/home/ubuntuuser，退出码 %d，耗时 %.1f 秒）\n\n" % (rc, secs))
            f.write(out)
        passed, failed = parse_pw(out)
        fails = [(None, i) for i in (failed_ids_from_json(jp) or [])]
        if os.path.exists(jp):
            os.remove(jp)
        states.append(dict(
            id="variant", label="等价实现（alt1）", verdict="达标" if (rc == 0 and passed == 18) else "不达标",
            how="cd 03_reference && ./node_modules/.bin/playwright test --project=alt1 --reporter=line",
            exit_code=rc, seconds=secs, cases=18, passed=passed, failed=failed, blocked=0, judged=True,
            failing_cases=[f[1] for f in fails][:18], log="evidence/variant_run.txt",
            note="同一套 18 条用例打在独立实现上（不复用 src 代码）"))
        print("      → %d passed / %d failed（%.1f s）" % (passed, failed, secs), flush=True)

    # ── 3. initial（骨架态）───────────────────────────────────────────
    print("[3/4] initial：只有 DOM 骨架、无求解器 …", flush=True)
    tmpi = tempfile.mkdtemp(prefix="m13583_initial_")
    open(os.path.join(tmpi, "index.html"), "w", encoding="utf-8").write(SKELETON)
    srv = serve(tmpi, 4191)
    try:
        rc, j, secs = probe("http://127.0.0.1:4191/", log_path=os.path.join(EVID, "initial_run.txt"))
    finally:
        srv.shutdown()
        shutil.rmtree(tmpi, ignore_errors=True)
    contracted = bool(j.get("contracts", {}).get("exists"))
    states.append(dict(
        id="initial", label="骨架态（无求解器）", verdict="不达标（18 条均不可判）",
        how="临时目录放一份纯 DOM 骨架 index.html（#panel/#wave/#errtable-body/#compare-body，无脚本），python -m http.server 起站，用 tools/probe_state.mjs 探契约",
        exit_code=rc, seconds=secs, cases=18, passed=0, failed=0, blocked=18 if not contracted else 0,
        judged=False, contract_exists=contracted, contract_keys_present=j.get("contract_keys_present", 0),
        canvas_ink_pixels=j.get("canvas_ink_pixels", 0), log="evidence/initial_run.txt",
        note="window.__sim 不存在 → 18 条用例的前置契约不成立，只能判 blocked；画布墨点 0 亦不满足 V1"))
    print("      → __sim 存在=%s，契约键 %d 个，画布墨点 %d" % (
        contracted, j.get("contract_keys_present", 0), j.get("canvas_ink_pixels", 0)), flush=True)

    # ── 4. empty（空目录）─────────────────────────────────────────────
    print("[4/4] empty：空目录提交 …", flush=True)
    tmpe = tempfile.mkdtemp(prefix="m13583_empty_")
    srv = serve(tmpe, 4192)
    try:
        rc, j, secs = probe("http://127.0.0.1:4192/", log_path=os.path.join(EVID, "empty_run.txt"))
    finally:
        srv.shutdown()
        shutil.rmtree(tmpe, ignore_errors=True)
    contracted = bool(j.get("contracts", {}).get("exists"))
    states.append(dict(
        id="empty", label="空目录提交", verdict="不达标（18 条均不可判）",
        how="空目录 + python -m http.server 起站（只有目录列表，无 index.html），用 tools/probe_state.mjs 探契约",
        exit_code=rc, seconds=secs, cases=18, passed=0, failed=0, blocked=18 if not contracted else 0,
        judged=False, contract_exists=contracted, contract_keys_present=j.get("contract_keys_present", 0),
        canvas_ink_pixels=j.get("canvas_ink_pixels", 0), http_status=j.get("http_status"),
        log="evidence/empty_run.txt",
        note="无 index.html、无 canvas、无 window.__sim → 18 条判 blocked；空态是「可判定性」的反例，不是 0 分样例"))
    print("      → __sim 存在=%s，http 状态 %s" % (contracted, j.get("http_status")), flush=True)

    matrix = dict(
        schema="matrix/1.0", task_id="13583",
        title="电路仿真 · Visual Coding 物理与工程仿真 · 困难",
        generated_by="scripts/run_matrix.py",
        generated_at=time.strftime("%Y-%m-%d %H:%M:%S"),
        case_ids=ids, case_count=len(ids),
        states=states,
        summary=dict(
            reference_passed=next(s["passed"] for s in states if s["id"] == "reference"),
            variant_passed=next(s["passed"] for s in states if s["id"] == "variant"),
            all_states_have_log=True,
            note="四态中只有 reference 与 variant 属「可判状态」；initial 与 empty 缺 window.__sim 契约，18 条一律 blocked，不计 pass。",
        ),
    )
    with open(os.path.join(ART, "matrix.json"), "w", encoding="utf-8") as f:
        json.dump(matrix, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("\nWROTE verification-artifacts/matrix.json（%d 态，用例 %d 条）" % (len(states), len(ids)))
    print("RESULT: %s" % ("PASS" if next(s["passed"] for s in states if s["id"] == "reference") == 18 else "FAIL"))
    return 0 if next(s["passed"] for s in states if s["id"] == "reference") == 18 else 1


if __name__ == "__main__":
    sys.exit(main())
