#!/usr/bin/env bash
# 13583 题包 · 一键复跑（对应标书 9.1「`bash run.sh` 退出码 0、末行 RESULT: PASS」）
#
# 做四件事，任一步失败立即退出（非 0）：
#   1. 构建参考成品（离线，用包内 node_modules）
#   2. 可复算校验：种子重跑一致 / 指纹一致 / 授权原句两处一致 / 基线逐键复算 / 口径机械检查 / 参考稿自洽 / 结构完整
#   3. 跑 18 条 Playwright 用例（--project=main，18 passed 才过）
#   4. 打指纹清单 evidence/sha256sums.txt 并收尾
#
# 依赖：python3（≥3.10）、包内 03_reference/node_modules（离线可用）。
# 浏览器：Playwright chromium 缓存在 $HOME/.cache/ms-playwright，脚本会显式设置 HOME。
set -uo pipefail

PKG="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REF="$PKG/03_reference"
export HOME="${HOME:-/home/ubuntuuser}"
if [ ! -d "$HOME/.cache/ms-playwright" ] && [ -d "/home/ubuntuuser/.cache/ms-playwright" ]; then
  export HOME="/home/ubuntuuser"
fi

say() { printf '%s\n' "$*"; }
fail() { say ""; say "RESULT: FAIL — $*"; exit 1; }

say "13583 题包一键复跑 · 目录 $PKG"
say "HOME=$HOME（Playwright 浏览器缓存取自 $HOME/.cache/ms-playwright）"
say ""

command -v python3 >/dev/null 2>&1 || fail "缺 python3"
[ -d "$REF/node_modules" ] || fail "缺 $REF/node_modules（离线包应随包附带；有网时可先 cd 03_reference && npm ci）"
[ -x "$REF/node_modules/.bin/playwright" ] || fail "03_reference/node_modules 里没有 playwright 可执行文件"
[ -x "$REF/node_modules/.bin/vite" ] || fail "03_reference/node_modules 里没有 vite 可执行文件"
[ -x "$REF/node_modules/.bin/tsx" ] || fail "03_reference/node_modules 里没有 tsx 可执行文件"

say "① 构建参考成品（vite build）"
( cd "$REF" && ./node_modules/.bin/vite build >/tmp/13583_build.log 2>&1 ) || { sed -n '1,40p' /tmp/13583_build.log; fail "vite build 失败"; }
tail -3 /tmp/13583_build.log
say ""

say "② 可复算校验（scripts/determinism_check.py）"
python3 "$PKG/scripts/determinism_check.py" || fail "determinism_check 未全过（见 evidence/determinism.txt）"
say ""

say "③ 18 条 Playwright 用例（--project=main）"
( cd "$REF" && ./node_modules/.bin/playwright test --project=main --reporter=line ) >/tmp/13583_pw.log 2>&1
rc=$?
tail -6 /tmp/13583_pw.log
[ $rc -eq 0 ] || { say ""; grep -E "^\s+[0-9]+\)" /tmp/13583_pw.log | head -20; fail "Playwright 用例未全绿（退出码 $rc）"; }
say ""

say "④ 复算一遍用例计数"
passed=$(grep -oE "[0-9]+ passed" /tmp/13583_pw.log | tail -1 | grep -oE "[0-9]+")
[ "$passed" = "18" ] || fail "通过用例数 $passed ≠ 18"

say "指纹清单：evidence/sha256sums.txt（$(wc -l < "$PKG/evidence/sha256sums.txt") 个文件）"
say ""
say "RESULT: PASS"
