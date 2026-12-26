#!/usr/bin/env bash
# 收尾收口脚本（给接手 worker 用）：修 determinism 自指纹 → 落 final_verify.py → 跑完整个收尾链
set -euo pipefail
cd /home/ubuntuuser/桌面/交付_13583
export HOME=/home/ubuntuuser

echo "== [1/3] 修 determinism_check.py：指纹清单排除 determinism.txt 自身 =="
python3 - <<'PY'
p = "scripts/determinism_check.py"
t = open(p, encoding="utf-8").read()
old = 'if f in ("sha256sums.txt",) or f.startswith(".pw_"):'
new = 'if f in ("sha256sums.txt", "determinism.txt") or f.startswith(".pw_"):'
if old in t:
    open(p, "w", encoding="utf-8").write(t.replace(old, new))
    print("patched")
else:
    print("already ok")
PY

echo "== [2/3] 落 final_verify.py =="
cp scripts/final_verify.py.txt scripts/final_verify.py
chmod +x scripts/final_verify.py
python3 -c "import ast,sys;ast.parse(open('scripts/final_verify.py',encoding='utf-8').read());print('syntax ok')"

echo "== [3/3] 跑收尾总流程 =="
python3 scripts/final_verify.py
echo "PREP DONE rc=$?"
