# RUN_LOG · 交付_13583 建包与验证流水

记录这一包从「半成品」补到「本地可提交」的每一步实测：做了什么、命令是什么、结果是多少、修了什么。所有结论都能在 `evidence/` 里找到对应文件。

## 一、起点（勘察）

- 起点状态：`交付_13583/` 只有七个目录；`02_input/`（5 份素材 + 生成脚本）与 `03_reference/`（参考实现 source、18 条用例、oracle.py、node_modules 52 包）齐备；**`01_requirement/`、`04_rubric/`、`05_license/`、`docs/`、`evidence/` 五个目录为空**；根目录无 `README.md` / `run.sh` / `RUN_LOG.md`；无 `scripts/`、`verification-artifacts/`、`alt1/`。
- 只读勘察确认的关键口径：12 行工况（5 行脏数据）、12 行扫描、100 帧激励、`dt = 2.5 µs`、`seed = 20261224`、18 条自动化用例（F1–F10 / Q1–Q4 / V1、V3、V4、V5）+ 2 条目检（V2、V6）。
- 工具链限制（本机实测）：`npx` 对外部包不可用 → 一律走 `./node_modules/.bin/{vite,playwright,tsx}`；Playwright 浏览器缓存在 `/home/ubuntuuser/.cache/ms-playwright`，跑测时须 `HOME=/home/ubuntuuser`。

## 二、补的四件套与文档

| 动作 | 产物 | 结果 |
|---|---|---|
| 写第一轮需求（十条 + 五步验收动作 + 合规段授权原句） | `01_requirement/原始需求.md` | 成 |
| 写第二轮追加四条、第三轮追加五条 + 边界收口 | `01_requirement/需求演进_第2轮.md`、`需求演进_第3轮.md` | 成 |
| `scripts/gen_rubric.py` 单源产出 rubric 与需求映射 | `04_rubric/rubric.json`、`04_rubric/rubric.md`、`docs/RUBRIC.md`、`docs/REQUIREMENT_MAP.md`、`01_requirement/验收口径.md`、`docs/BLOCKING_CRITERIA.md` | 20 条（视觉 6 / 功能 10 / 定量 4）、R01–R20 双向覆盖 |
| 补两位机械校验器（原 `package.json` 引用了但文件不存在） | `03_reference/tools/check_rubric.ts`、`check_requirement_map.ts` | 均 rc=0 |
| 写字段字典与素材说明 | `02_input/docs/字段字典.md`、`docs/素材说明.md` | 5 行脏数据、指纹、复算方法入档 |
| 画三张参考视觉稿（口径稿，手写 SVG，无外链字体） | `02_input/design/01_仿真台.svg`、`02_波形与误差表.svg`、`03_768.svg` | 自洽校验过（C6） |
| 许可证 | `05_license/授权说明.md`、`依赖许可证清单.md`、`licenses/` 50 份原文 | 52 个包实测登记，授权原句与需求两处逐字一致 |

## 三、修掉的三处参考实现问题（本轮实测发现）

这三处都是「多处口径 / 死代码」类问题，修法是**单源化**，不是改行为（修完 18/18 仍全过）：

1. **`src/integrate/trap.ts`、`src/integrate/be.ts` 无人 import**。`stepper.ts` 自己直接调 `solveStep(..., this.method, ...)`，两个「积分方法」文件是死的 —— 于是「梯形法退成后向欧拉」这类变异打不到任何活路径（首轮 M1 变异实测 18 passed / 0 failed，就是被这个坑住的）。改法：`stepper.ts` 的 `advance()` 按 `method` 分发到 `trapStep` / `beStep`。
2. **KCL 残差有两份实现**：`sample/kcl.ts` 的 `residualFromCurrents` / `maxResidual` / `maxResidualRecomputed` 无人调用，真正算残差的是 `model/mna.ts::solveStep` 里的内联求和（`out.res`）。改法：删掉 `kcl.ts` 里的重复实现，口径单点留在 `mna.ts`（M8 变异也就落在 `mna.ts` 的求和上）。
3. **闭式 τ 有两份口径**：扫描表用 `engine.ts` 内联的 `r_ohm * c_uf * 1e-6`，而面板用 `analytic.closedForm()`。改法：扫描表改为调 `closedForm('rc_charge', ...).tau`，口径单源（M7 变异才打得动 Q1）。

## 四、实测

- 参考成品：`./node_modules/.bin/playwright test --project=main` → **18 passed**（首轮 35.2 秒、构建 1.03 秒；收尾总流程复跑 88.7 秒，见下 `实测数字`）。
- 变异体：8 个单点变异体逐个在临时副本上跑同一套 18 条用例（`scripts/run_mutants.py`）。首轮只抓住 4/8（M3、M4、M5、M6）：M1/M2 因上面第 1、2 条死代码打空，M7/M8 因口径重复 + M8 锚点不唯一打空；补完单源化与锚点后**全量重跑 8 个变异体 → 抓住 8/8**（M1 252.4 s / M2 404.3 s / M7 161.3 s / M8 152.1 s），逐条见下表 `实测数字` 节。
- 四态矩阵：`scripts/run_matrix.py` → `verification-artifacts/matrix.json`。
- 可复算：`scripts/determinism_check.py` 七项（种子重跑、素材指纹、授权原句两处、基线逐键、rubric/映射机械检查、三张参考稿自洽、七目录无空 + 行数 13/13/101）。
- 干净目录复跑：`tar` 拷到 `/tmp/verify_13583`（`node_modules` 软链指向随包副本）→ `bash run.sh` → 日志落 `05_license/verify_log.txt`。

<!-- AUTO:实测（由 scripts/final_verify.py 覆写本节） -->

### 实测数字（2026-12-27 00:54:24）

- 参考成品：18 passed / 0 failed（55.3 秒）
  - 状态 `reference`（参考成品（03_reference））：passed=18 failed=0 blocked=0 → 判 达标
  - 状态 `variant`（等价实现（alt1））：passed=18 failed=0 blocked=0 → 判 达标
  - 状态 `initial`（骨架态（无求解器））：passed=0 failed=0 blocked=18 → 判 不达标（18 条均不可判）
  - 状态 `empty`（空目录提交）：passed=0 failed=0 blocked=18 → 判 不达标（18 条均不可判）
- 八个变异体：抓住 8/8
  - M1 `03_reference/src/integrate/trap.ts`：梯形法退成后向欧拉，只剩一阶 → 实际失败 F1,F10,F4,F5,F7,Q1,Q2,Q3；期望 Q3,F4；hit=是
  - M2 `03_reference/src/sample/taufit.ts`：τ 不做插值，取最近步点 → 实际失败 F1,F4,F7,Q1,V3；期望 Q1,F4；hit=是
  - M3 `03_reference/src/model/netlist.ts`：电阻硬编码 1000 欧，不读元件值 → 实际失败 F1,F10,F4,F7,Q1,Q2；期望 Q1,Q2；hit=是
  - M4 `03_reference/src/model/mna.ts`：电导 stamp 符号写成 +G，KCL 符号反 → 实际失败 F1,F10,F4,F5,F6,F7,F9,Q1,Q2,Q3,V3,V4；期望 Q2,F4；hit=是
  - M5 `03_reference/src/integrate/accumulator.ts`：时间缩放改成 dt 乘缩放系数（本包里等价落点：每帧步数不再随 scale 变化，帧数不成反比） → 实际失败 F2；期望 F2；hit=是
  - M6 `03_reference/src/sample/generator.ts`：激励改用 Math.random，丢掉固定种子（标书落点写作 stimulus.ts，本包生成器在 generator.ts，判据不变） → 实际失败 F6；期望 F6；hit=是
  - M7 `03_reference/src/model/analytic.ts`：时间常数公式写成 τ = 2·R·C → 实际失败 Q1；期望 Q1,F9；hit=是
  - M8 `03_reference/src/model/mna.ts`：残差求和漏掉最后一条支路 → 实际失败 F4,Q3,V4；期望 Q3；hit=是
- 指纹清单：evidence/sha256sums.txt，177 个文件（`sha256sum -c evidence/sha256sums.txt` 可逐行验）
- 文件数（不含 node_modules / dist / test-results / .git / playwright-report，且不含 sha256sums.txt / determinism.txt / final_verify_log.txt 三件自指·日志件）：177
- 干净目录复跑：`05_license/verify_log.txt`（末行 `RESULT: PASS`）

RESULT: PASS

## 五、alt1 等价实现与 26 项对照（2026-12-27，程默 chengmo · 第二轮）

起点：`03_reference/alt1/` 当时是 `03_reference/` 的逐字节副本（24 文件），不算交付；本轮重写为独立实现并补齐数值对照。

| 件 | 结果 | 证据 |
|---|---|---|
| `03_reference/alt1/{index.html,css/style.css,js/app.js,js/solver.js}` | 4 文件、纯静态、零构建、零依赖；**不复用 `03_reference/src` 任何代码**；换算法口径：稀疏三元组 MNA + 列主元 LU 分解 + 整步计数器（dt=2.5 µs × 2400 步、采样步距 24 步 × 100 点）+ CSV 采样 + 手写 SVG 折线；四份素材按绝对路径 `/cases.csv` `/sweep.csv` `/stimulus.csv` `/solver.json` 读取（与参考成品同一份 `02_input`） | 全树指纹见 `evidence/sha256sums.txt` |
| `./node_modules/.bin/playwright test --project=alt1` | **18 passed / 0 failed**（同一套 18 条用例，含 V1/V3/V4/V5 与 F1–F10、Q1–Q4） | `evidence/variant_run.txt`；四态矩阵 `variant` 行由「未交付 blocked×18」翻成「达标 passed=18」 |
| `evidence/alt1_vs_ref.json` | **26/26 在容差内**（五组条目 12/12/11/10/16：cases 12 行 + sweep 12 行 + rlc 11 字段 + kcl 10 字段 + meta 16 键） | 生成器 `scripts/alt1_vs_ref.mjs`（读 `03_reference/baseline/circuit_baseline.json` + alt1 数值核；`node scripts/alt1_vs_ref.mjs` 可复算） |

- 对照口径（写在 JSON 顶层 `tolerances`）：`kcl_tol=1e-9`、`tol_vs_analytic=1e-4`、`tol_vs_oracle=5e-3`、`tau_fit_tol=1e-3`、探针 vs 同 dt 参考值 `1e-6`、τ 同粒度相对 τ `1e-5`、BE 负对照阶数 ±0.2；结构/参数项精确相等。
- 已登记的口径差（逐项 note 有原值，不影响等价判定）：① τ_fit 同粒度下 alt1 用指数插值、基线用线性插值，差 ≤0.04% τ；② τ_nearest 界面按 60 µs 采样网格取最近采样点、基线按 dt 步级取最近步点（同粒度对齐后一致）；③ C-06 的 `max_rel_err_v` 两侧都是 1e-13 V 尾部浮点噪点；④ rlc `mp_rel_err` alt1 2.59e-3 vs 基线 5.12e-4（60 µs 网格峰值，均 ≤5e-3）；⑤ BE 负对照 `be_order` alt1 0.9988 vs 基线 0.9770（两侧都落 0.8–1.2 一阶区间）。
- 精度自检口径：alt1 无 oracle，精度改用 dt/16 细网格自比对（F4），12 行 `max |v−v_exact|/Vsrc` ≤ 2.4e-5 ≪ 1e-4；`precision()` 按参考实现同口径对 12 行一律按阶跃激励对闭式解复核（`cases.csv` 的 `src_type` 列不影响精度复核）。
- 审后改包：本包是「审后改包」（加了 alt1 与 evidence），凭据须重签（签出改即废）；平台建仓 / push / precheck / 提交归沈确（主会话）。

## 六、待办（下一轮）

1. **建仓与投递归主会话**：本包只做到「本地可提交」，未建公开仓、未 `git push`、未调平台 API、未 precheck（按 12-26 分工铁律：打手只生产—交付包落盘 + 回执 + 卡片 comment）。

—— 顾清（guqing）（首轮 2026-12-26）／程默（chengmo）（第二轮补 alt1 2026-12-27）
