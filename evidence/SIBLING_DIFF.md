# 与同族单的差异点（六列对照）

同族单取 `交付_13470`（抛体运动 · Visual Coding 物理与工程仿真 · 中等，同批中标、同一上游标书模板 9.x）。两单共用「四件套 + 许可证 + 证据 + 一键复跑」的骨架，但下列各点不同，逐条给差异理由，供评审判断「哪些是模板复用、哪些是本题特有」。

| 对比项 | 本单 13583 | 同族单 13470 | 是否同名 | 差异说明 | 差异理由 |
|---|---|---|---|---|---|
| 题号与场景 | 13583 · 电路仿真 | 13470 · 抛体运动 | 是否 | 同属「物理与工程仿真」，仿真对象一个是有源电路网表，一个是刚体抛体 | 同一题族不同物理域，数值核心不同（MNA 线性方程组 vs 常微分方程积分） |
| 难度档位 | 困难 | 中等 | 否 | 困难档多了二阶暂态、时间缩放、KCL 残差与性能预算 | 上游 9.2 把「输入清洗 × 缩放解耦 × 数值账目」三层咬合定为困难档 |
| 顶层目录 | `01_requirement 02_input 03_reference 04_rubric 05_license docs evidence scripts`（七个目录 + 三个根文件） | `01_requirement 02_input 04_rubric 05_license docs evidence scripts task starter solution verifier` | 否 | 本单按 13583 标书 9.1 的目录口径落盘，参考成品放 `03_reference/`；13470 用 starter/solution/verifier 三角色命名 | 两单上游标书的交付树写法不同，按各自标书执行，不强行统一 |
| 断言编号体系 | V1–V6（视觉 6）、F1–F10（功能 10）、Q1–Q4（定量 4），共 20 条 | C1–C10（10 条 checks） | 否 | 本单分三维度编号，视觉/功能/定量各带阈值；13470 是单层 C 编号 | 13583 标书 7.1 要求「视觉 6 + 功能 10 + 定量 4」的三维二十条 |
| 自动/目检划分 | 18 条自动（V1、V3–V6、F1–F10、Q1–Q4）+ 2 条目检（V2 波形观感、V6 误差表观感） | 10 条全自动 | 否 | 本单留两条目检项，与自动项同权计分但由截图与数值表交叉核对 | 视觉题必须有「画得像不像」这一层，13583 标书 7.1 单列目检项 |
| 校验器形态 | Playwright 18 条（DOM 契约 + 数值 + 截图）+ `tools/oracle.py` 独立复算基线 + `tsx` 两个口径检查器 | pytest 14 条 + `verifier/oracle.py` 复算 + `verify.py` | 否 | 本单前端交互是验收主体，走真浏览器；13470 是 CLI 为主，走 pytest | 13583 的 AC2/AC3 要求 1280×800 与 768×1024 两档真渲染、滚不动、无横向滚动 |
| 数值基线 | `03_reference/baseline/circuit_baseline.json`（cases 12 / sweep 12 / rlc 11 / kcl 10 / meta 16） | `verifier/baseline/analytic_baseline.json` | 否 | 键名与结构不同：本单按「工况 / 扫阻 / 二阶 / 残差梯队 / 元信息」五组 | 本单要同时核 τ、V_ss、M_p 与 KCL 观测阶梯队 |
| 变异体落点 | `src/integrate/trap.ts`、`src/sample/taufit.ts`、`src/model/netlist.ts`、`src/model/mna.ts`、`src/integrate/accumulator.ts`、`src/sample/generator.ts`、`src/model/analytic.ts`、`src/sample/kcl.ts` | `src/rk4.mjs`、`src/integrate.mjs`、`src/units.mjs`、`src/forces.mjs` 等 | 否 | 本单 8 个变异体打在梯形积分、τ 插值、电阻读取、电导符号、缩放累加器、种子生成器、τ 公式、KCL 求和上 | 13583 标书 8.3 逐行指定了八个落点；其中 M6 在本包里落到 `generator.ts`（生成器实际所在文件），判据不变 |
| 素材与脏数据 | 12 行工况（5 行脏：`470 nF`、`1.5 kΩ`、两处留空、`2e-1`）+ 12 行扫阻 + 100 帧激励 + solver.json | 6 行工况 + 7 行角度 + 40 帧强阵风 | 否 | 本单脏行占比 5/12，且单位混用（nF/kΩ）与缺列并存，要求「换算而非当数」 | 标书 9.2 第一层难度；`_generation_facts.json` 给出生成端事实作独立复核 |
| 运行入口 | 根 `run.sh`（构建 → 可复算校验 → 18 条用例 → 指纹清单，末行 `RESULT: PASS`） | 根 `run.sh` + `python3 -m pytest verifier` | 否 | 本单 run.sh 把「种子重跑一致 + 指纹一致 + 授权原句一致 + 基线复算 + 口径检查 + 参考稿自洽 + 结构完整」串成一条链 | 13583 标书 9.1 要求 `bash run.sh` 退出码 0 且末行 `RESULT: PASS` |
| 独立/等价实现 | `03_reference/alt1/`（已交付：4 文件纯静态独立实现，稀疏三元组 MNA + 列主元 LU + 整步计数器 + CSV 采样 + SVG；`--project=alt1` 18/18；`evidence/alt1_vs_ref.json` 26/26 在容差内） | `verifier/variant/alt_impl/`（已交付，假阳性 0） | 否 | 本单是等价实现（换算法口径）+ 26 项数值对照；13470 是变异假阳性口径 | 13583 标书 9.6 要求「不共享 src、换算法口径」的第二套实现与逐项对照；2026-12-27 第二轮补齐 |
| 许可证落地 | `05_license/授权说明.md` + `依赖许可证清单.md` + `licenses/`（实测装上 52 个包、抄录 50 份原文） | `05_license/` + `docs/SOURCES_AND_LICENSES.md` | 部分同名 | 本单把「授权原句」做成机器可校验的一条：两处文件逐字比对，任一处不对 C3 即红 | 13583 标书 9.1 明确要求两处一字不差，可 `diff` 或字符串比对确认 |
| 证据集 | `reference_run.txt`、`variant_run.txt`、`initial_run.txt`、`empty_run.txt`、`mutant_M1..M8.txt`、`mutants.json`、`determinism.txt`、`sha256sums.txt`、矩阵 `verification-artifacts/matrix.json` | `pytest_run.txt`、`run_lines.txt`、`mutants_summary.json`、`evidence/screenshots/` | 否 | 本单单出四态矩阵与「契约探针」两个反例态（initial/empty 判 blocked，不判 pass） | 13583 标书 8.5 要求说明「哪些状态判 blocked、为什么不判 pass」 |

## 一句话

骨架同源（四件套 + 许可证 + 证据 + 一键复跑），内容全是本单特有的：三维二十条断言、五组基线、八个指定落点的变异体、两档视口与四档缩放；`alt1/` 等价实现也已补齐（2026-12-27 第二轮：18/18 + 26 项对照全在容差内），与 13470 的 variant 一样落在「已交付」一档。
