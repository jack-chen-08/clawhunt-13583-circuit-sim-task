#!/usr/bin/env bash
# 收尾脚本（接手 worker 用）：
#   [1] 修 determinism_check.py 自指纹、run_matrix.py 的一处注记
#   [2] 把 .txt 落成 .py / .mjs（本包在 worker cwd 被回收时只能写 .md/.txt，故留 .txt 版本）
#   [3] 跑 scripts/final_verify.py（变异体补齐 → 四态矩阵 → 截图 → 干净目录复跑 → MANIFEST → 指纹 → RUN_LOG 实测节 → 回执）
#
# 用法：cp scripts/prep_final.sh.txt scripts/prep_final.sh && bash scripts/prep_final.sh
set -euo pipefail
cd /home/ubuntuuser/桌面/交付_13583
export HOME=/home/ubuntuuser

echo "== [1/3] 打两处小补丁 =="
python3 - <<'PY'
import io

p = "scripts/determinism_check.py"
t = open(p, encoding="utf-8").read()
old = 'if f in ("sha256sums.txt",) or f.startswith(".pw_"):'
new = 'if f in ("sha256sums.txt", "determinism.txt") or f.startswith(".pw_"):'
print("determinism:", "patched" if old in t else "already ok")
if old in t:
    open(p, "w", encoding="utf-8").write(t.replace(old, new))

p2 = "scripts/run_matrix.py"
t2 = open(p2, encoding="utf-8").read()
o2 = "（V1、V3–V6、F1–F10、Q1–Q4）"
n2 = "（V1、V3、V4、V5、F1–F10、Q1–Q4；V2、V6 为目检项）"
print("run_matrix:", "patched" if o2 in t2 else "already ok")
if o2 in t2:
    open(p2, "w", encoding="utf-8").write(t2.replace(o2, n2))
PY

echo "== [2/3] 落 .py / .mjs =="
cp scripts/final_verify.py.txt scripts/final_verify.py
cp scripts/capture_shots.mjs.txt scripts/capture_shots.mjs
chmod +x scripts/final_verify.py
python3 -c "import ast;ast.parse(open('scripts/final_verify.py',encoding='utf-8').read());print('final_verify syntax ok')"
python3 -c "import ast;[ast.parse(open(f,encoding='utf-8').read()) for f in ['scripts/run_matrix.py','scripts/determinism_check.py','scripts/gen_manifest.py','scripts/run_mutants.py']];print('all py syntax ok')"

echo "== [3/3] 跑收尾总流程 =="
python3 scripts/final_verify.py
echo "PREP DONE rc=$?"
