# 交付_13583 · 电路仿真题包（Visual Coding 物理与工程仿真 · 困难）

一句话：给一份带 5 行脏数据的 12 行电路工况表，交付一个能定位到「数值账目」的电学暂态仿真题包——四件套（原始需求／输入素材／参考成品／rubric）同包，18 条自动化用例 + 2 条目检项、8 个变异体、一键复跑与可核验证据齐备。

## 一、先跑一遍

```bash
bash run.sh          # 构建 → 可复算校验 → 18 条 Playwright 用例 → 指纹清单，末行 RESULT: PASS
```

需要 `python3`（≥3.10）与 `03_reference/node_modules`（体积原因不入仓：`cd 03_reference && npm ci` 可装回；离线镜像可用 npm 缓存）；Playwright chromium 缓存在 `$HOME/.cache/ms-playwright`，脚本会自动把 `HOME` 指到有缓存的那个（本机为 `/home/ubuntuuser`）。分项复跑见第三节。

## 二、目录树

```
交付_13583/
├── run.sh                          一键复跑（末行 RESULT: PASS）
├── README.md                       本文件
├── RUN_LOG.md                      建包与验证流水（含未完成项）
├── MANIFEST.md                     文件清单（路径 / 字节 / 作用）
├── 01_requirement/                 原始需求（委托方第一人称，三轮）
│   ├── 原始需求.md                 第一轮十条 + 五步验收动作 + 合规段（含授权原句）
│   ├── 需求演进_第2轮.md            追加四条：电感与二阶、KCL 残差、时间缩放、激励
│   ├── 需求演进_第3轮.md            追加五条 + 边界：分享、导出、响应式、性能、误差表、边界收口
│   └── 验收口径.md                  R01–R20 逐条原句 / 落点 / 断言编号（生成器产出）
├── 02_input/                       输入素材
│   ├── params/                     四份数值素材 + _generation_facts.json（种子 20261224）
│   ├── scripts/gen_inputs.py       生成脚本（--verify 复跑一致）
│   ├── design/                     三张自绘口径稿（01_仿真台 / 02_波形与误差表 / 03_768）
│   └── docs/字段字典.md             字段与单位口径的唯一说明
├── 03_reference/                   参考成品（Vite + TypeScript，五层结构）
│   ├── src/  tests/  tools/        实现、18 条 Playwright 用例、oracle.py / 三个检查器
│   ├── baseline/circuit_baseline.json  数值基线（cases/sweep/rlc/kcl/meta）
│   ├── dist/                       构建产物（`dist/` 与 `node_modules/` 不入仓，`.gitignore` 已列；`npm ci && npx vite build` 可重建）
│   └── alt1/                       等价实现（4 文件纯静态：index.html + js/solver.js + js/app.js + css/style.css）
├── 04_rubric/                      20 条 rubric（视觉 6 / 功能 10 / 定量 4）
├── 05_license/                     授权说明、依赖许可证清单、licenses/ 原文
├── docs/                           RUBRIC / REQUIREMENT_MAP / BLOCKING_CRITERIA / 素材说明
├── evidence/                       复跑日志、变异体记录、确定性校验、指纹清单、截图
├── verification-artifacts/         四态矩阵 matrix.json
└── scripts/                        gen_rubric / run_matrix / run_mutants / determinism_check …
```

## 三、分项复跑

| 想核什么 | 命令 | 看哪个产物 |
|---|---|---|
| 18 条自动化用例 | `cd 03_reference && HOME=/home/ubuntuuser ./node_modules/.bin/playwright test --project=main --reporter=line` | `evidence/reference_run.txt` |
| 四态矩阵（含两个反例态） | `python3 scripts/run_matrix.py` | `verification-artifacts/matrix.json` |
| 八个变异体 | `python3 scripts/run_mutants.py` | `evidence/mutant_M1..M8.txt`、`evidence/mutants.json` |
| 种子/指纹/授权/基线六项一致 | `python3 scripts/determinism_check.py` | `evidence/determinism.txt`、`evidence/sha256sums.txt` |
| rubric 与需求映射机械校验 | `cd 03_reference && ./node_modules/.bin/tsx tools/check_rubric.ts && ./node_modules/.bin/tsx tools/check_requirement_map.ts` | 终端 `RESULT: PASS` |
| 基线逐键复算 | `python3 03_reference/tools/oracle.py --check` | 终端 `baseline: OK` |
| 目检截图 | `HOME=/home/ubuntuuser node scripts/capture_shots.mjs` | `evidence/screenshots/` |
| rubric 改判据 | `vim scripts/gen_rubric.py` 后 `python3 scripts/gen_rubric.py` | 同时产出 `04_rubric/rubric.json`、`04_rubric/rubric.md`、`docs/RUBRIC.md`、`docs/REQUIREMENT_MAP.md`、`docs/BLOCKING_CRITERIA.md`、`01_requirement/验收口径.md` |

## 四、判定口径

- **20 条 rubric**：视觉 6（V1–V6，V2、V6 目检）、功能 10（F1–F10）、定量 4（Q1–Q4）。逐条五字段（编号／维度／判定方法／期望值／通过条件）见 `docs/RUBRIC.md`，机器可读见 `04_rubric/rubric.json`。
- **优先级**：五条阻塞项一票否决（`docs/BLOCKING_CRITERIA.md`）：不会跑／数字错／假实现／口径不合／写死。
- **等价实现同样必须通过**：任何按 `01_requirement/` 写成的实现，过 20 条即算达标。
- **难度集中在三处**：① 5 行脏数据的单位换算与缺省回填（C-04 把 `470 nF` 当 470 微法，τ 差 1000 倍）；② 时间缩放只改每帧步数、不改 dt，且余量跨帧保留；③ 数值账目必须可复算（闭式 1×10⁻⁴、独立复算 0.5%、KCL 残差 1×10⁻⁹ 安、观测阶 2.0±0.2）。

## 五、交付状态（如实登记）

| 项 | 状态 |
|---|---|
| 01 需求三份 + 验收口径 | 已交付 |
| 02 素材四份 + 生成脚本 + 字段字典 + 三张口径稿 | 已交付，种子重跑一致 |
| 03 参考成品（实现 + 18 条用例 + oracle + 基线） | 已交付，18/18 通过 |
| 04 rubric 20 条（JSON 与 MD 同源） | 已交付 |
| 05 授权说明 + 依赖许可证（52 包 / 50 份原文） | 已交付 |
| evidence 四态矩阵 + 8 变异体 + 确定性校验 + 指纹 | 已交付 |
| 03_reference/alt1/ 等价实现 + 26 项比对 | 已交付：`--project=alt1` 18/18 通过，`evidence/alt1_vs_ref.json` 26/26 在容差内 |

## 六、授权

本包内的数值素材、参考稿、代码与文档由出题方自产，授权可用于模型训练与评测，允许改写、加工与再发布；第三方依赖按其原许可证使用，许可证原文随包附上。详见 `05_license/授权说明.md`。
