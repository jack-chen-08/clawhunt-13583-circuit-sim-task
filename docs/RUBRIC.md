# 13583 题包 · 验收 rubric（20 条）

**判定原则：等价实现同样必须通过。** 任何按 `01_requirement/` 实现并通过本表 20 条判定的写法都算达标，评审不得以「与参考成品写法不同」为由判否。

**本文件与 `04_rubric/rubric.json` 由 `scripts/gen_rubric.py` 同源生成**，改判据只改生成器，不允许两份说法不一致。

- 视觉 6 条（V1–V6，其中 V2、V6 为目检项）
- 功能 10 条（F1–F10，全部可由 Playwright 断言机械判定）
- 定量 4 条（Q1–Q4，阈值随 `03_reference/baseline/circuit_baseline.json` 的 meta 给出）

| 编号 | 维度 | 条目 | 判定方法 | 期望值 | 通过条件 | 自动化 | 断言落点 |
|---|---|---|---|---|---|---|---|
| V1 | 视觉 | 参数面板与画布布局 | 1280×800 截图量取元素外框（Playwright 用例 V1 自动版） | 面板宽 320 像素、主画布 960×540、四条滑块纵向等距 12 像素、无横向滚动条 | 四项数值全部落在容差内（面板 320±1、画布 960×540 精确、滑块间距 12±1.5） | 是 | `tests/visual.spec.ts::V1` |
| V2 | 视觉 | 坐标系与背景网格 | 与参考稿 01_仿真台.svg 目检比对，对照截图 evidence/screenshots/1280x800_full.png | 横轴 0 至 6 毫秒、纵轴 0 至 6 伏、每格 0.5 毫秒 × 1 伏共 12 × 6 格、零电平线标注 | 刻度集合等于 xTicksMs(13 点：0…6 步长 0.5) 与 yTicksV(7 点：0…6 步长 1)，零电平线存在 | 否（目检） | `目检：evidence/screenshots/1280x800_full.png` |
| V3 | 视觉 | 波形与 τ 标记 | 暂停在 τ 交点所在帧，量已走段线宽/未走段虚线/阈值线/交点圆点（Playwright 用例 V3 自动版） | 已走段 2 像素实线、未走段虚线、63.2% 阈值横线、交点 6 像素圆点并贴 τ 读数 | 已走段线宽 2±0.6 px、未走段 dasharray 非空、阈值线存在、圆点 6±1 px、τ 文本落在 0.99–1.01 ms | 是 | `tests/visual.spec.ts::V3` |
| V4 | 视觉 | KCL 残差曲线 | 取默认参数看曲线（Playwright 用例 V4 自动版） | 残差曲线与 1×10⁻⁹ 参考线同屏，纵轴对数刻度 10⁻¹⁸…10⁻⁸ 并标安培，点数等于采样点数 | 对数刻度 11 档、参考线 1 条且值 1e-9、曲线点数 = 100 | 是 | `tests/visual.spec.ts::V4` |
| V5 | 视觉 | 768 宽度排布 | 768×1024 截图（Playwright 用例 V5 自动版），对照 evidence/screenshots/768x1024_full.png | 面板堆到画布上方、四条滑块两列排布、无横向滚动条 | 面板 top < 画布 top、R 与 C 同行、L 与 V 同行、scrollWidth ≤ clientWidth + 1 | 是 | `tests/visual.spec.ts::V5` |
| V6 | 视觉 | 误差表视觉 | 与参考稿 02_波形与误差表.svg 目检比对，对照截图 evidence/screenshots/1280x800_full.png | 表头三行说明齐全、超阈行标红、表末有失败计数位 | 三行说明（步长/积分方法/τ 阈值）齐、阈值 0.1%、失败计数位显示 0 | 否（目检） | `目检：evidence/screenshots/1280x800_full.png` |
| F1 | 功能 | 四参数即时重算 | 依次改电阻、电容、电感、源电压，量同步重算耗时（Playwright 用例 F1） | 读数与波形在 100 毫秒内更新，四条滑块互不串值 | 单次重算 < 100 ms、改 R 后 c/l/v 不变、τ 读数 = 1.500 ms 与 0.750 ms | 是 | `tests/functional.spec.ts::F1` |
| F2 | 功能 | 时间缩放不改 dt | 同参数分别跑 0.25×/0.5×/1×/2×，比对采样序列（Playwright 用例 F2） | 两条采样序列逐点全等（时间戳、节点电压与支路电流 3 列），帧数成反比、总步数 2400 不变 | dt = 2.5e-6 不变、四档 samples JSON 逐字相等、steps = 2400、f(1×)/f(2×) ∈ (1.8, 2.2) | 是 | `tests/functional.spec.ts::F2` |
| F3 | 功能 | 播放、暂停、重置、单步 | 逐个点按钮（Playwright 用例 F3） | 单步一次前进 24 步、暂停期间步数不增、重置后时间归零而参数不变 | 步数 0→24/2400、playedIndex 暂停后两次读数相等、重置后 r_ohm 仍为 1200 | 是 | `tests/functional.spec.ts::F3` |
| F4 | 功能 | τ 拟合与节点电压 | 与闭式解比对（Playwright 用例 F4） | 节点电压与支路电流相对误差 ≤1×10⁻⁴、τ 拟合相对误差 ≤1×10⁻³，页面读数与内部值一致 | 12 行 maxRel ≤ 1e-4 且 KCL 残差 ≤ 1e-9、|τ_fit−τ|/τ ≤ 1e-3、最近步点值 > 0.00101、读数 1.000 ms/5.000 V/3.160 V/5.000 mA | 是 | `tests/functional.spec.ts::F4` |
| F5 | 功能 | 积分方法开关与阶梯振铃 | 梯形法与后向欧拉各跑四档步长（Playwright 用例 F5） | 梯形法观测阶落在 1.8 至 2.2、后向欧拉落在 0.8 至 1.2，切换方法后波形无非物理振铃 | trap 三档 order ∈ (1.8, 2.2)、be 三档 order ∈ (0.8, 1.2)、末档 trap 误差 < be 误差/5、切 be 后 100 点单调不降 | 是 | `tests/functional.spec.ts::F5` |
| F6 | 功能 | 激励与固定种子 | 同种子跑两次、再换种子跑一次（Playwright 用例 F6） | 同种子 100 点序列逐点一致，换种子结果不同；step/pulse/pl 三种激励可切换并可导出读回 | seed = 20261224、两次 100 点序列逐字相等、换种子不同、末点 step>4.5 / pulse<1.0 / pl 来自 stimulus.csv | 是 | `tests/functional.spec.ts::F6` |
| F7 | 功能 | 地址栏五参数可分享 | 改参数后复制链接新开页（Playwright 用例 F7） | 5 个参数（r/c/l/v/scale）回填、画面一致；缺省回默认，非法值给提示 | ?r=1500&c=0.5&l=0&v=4&scale=2 全部回填、改 R 后 URL 含 r=800、新页读数 0.400 ms、非法值 3 条提示且含「不是数字」 | 是 | `tests/functional.spec.ts::F7` |
| F8 | 功能 | 导出 CSV | 点导出后核对文件（Playwright 用例 F8） | 六列列序固定、12 行、行数与页面显示一致、行尾 LF、无 BOM | 表头逐字等于「电阻(Ω),电容(µF),电感(mH),闭式时间常数(ms),拟合时间常数(ms),相对误差」、13 行、无 CR、首字节非 0xEF、逐格与页面一致 | 是 | `tests/functional.spec.ts::F8` |
| F9 | 功能 | 闭式对照面板 | 打开对照面板（Playwright 用例 F9） | 闭式值、数值、相对误差三列齐全；L = 0 展示三条公式文本，L > 0 标注无闭式 τ 并给出 ζ 与 Mp 公式 | RC 三行且含 τ / v(6 ms) / v(0)、公式含「τ = R·C」与「exp(−t/τ)」；L>0 时 τ 含「无闭式」、公式含 ζ 与 Mp、行含「超调量」；RL 首行含 L/R | 是 | `tests/functional.spec.ts::F9` |
| F10 | 功能 | 非法输入与空态 | 取 R = 0、C = 0 与 V < 0（Playwright 用例 F10） | 3 种非法组合各给明确提示并含「时间常数无定义」，不白屏，控制台零报错 | R=0 整单拒绝且提示含「时间常数无定义」与「未改动」、C=0 提示含「C 必须大于 0」、V<0 提示含「源电压必须大于 0」、空态读数占位符「—」、网格 20 刻度 | 是 | `tests/functional.spec.ts::F10` |
| Q1 | 定量 | 12 行时间常数误差表 | 与 baseline/circuit_baseline.json 逐行比对（Playwright 用例 Q1 + tools/oracle.py --check） | 每行 τ 相对误差 ≤1×10⁻³，行序与 sweep.csv 一致，失败计数为 0 | 12 行 rel_err ≤ 1e-3（基线最坏 3.4795e-4）、行序同 sweep.csv、失败计数 0 | 是 | `tests/quantitative.spec.ts::Q1` |
| Q2 | 定量 | 节点电压与支路电流独立复算 | 与 tools/oracle.py 输出比对（oracle 步长 0.25 微秒，比前端细 10 倍） | 节点电压与支路电流相对误差不超过 0.5% | 12 个工况 maxRel ≤ 5e-3（实测最坏 1.584e-4）、maxRes ≤ 1e-9 | 是 | `tests/quantitative.spec.ts::Q2` |
| Q3 | 定量 | KCL 残差与步长收敛阶 | 读采样残差与四档步长误差（Playwright 用例 Q3 + tools/oracle.py --check） | 全部节点残差 ≤1×10⁻⁹ 安；梯形法观测阶 2.0 ± 0.2；步长加倍误差降到 1/4 | kcl_max ≤ 1e-9（实测 6.73e-16）、四档 err 比值 ≈4、order ≈2.0、be_order ∈ (0.8,1.2) | 是 | `tests/quantitative.spec.ts::Q3` |
| Q4 | 定量 | 性能预算 | 本机预构建 preview 下计时（1280×800、headless Chromium、固定窗口取中位） | FPS 中位数 ≥ 55、单步 ≤ 0.08 毫秒、整段 2000 步 ≤ 0.2 秒 | fpsMedian ≥ 55、singleStepMs ≤ 0.08、fullRunMs ≤ 200 | 是 | `tests/quantitative.spec.ts::Q4` |

## 判定口径说明

1. 每条只判「是／否」，不设「基本达标」；数值项按随包基线文件的阈值判定，容差写在「通过条件」列。
2. Q1–Q3 比的是 `03_reference/baseline/circuit_baseline.json`，基线由 `03_reference/tools/oracle.py --write` 现算写盘、`--check` 重算逐键比对，不是手写常量；改素材就得重算，算不回来断言即失败。
3. 20 条里 18 条自动化（`npx playwright test` 18 个用例逐条对应），V2 与 V6 为目检项，各附对照截图。
4. 一票否决项见 `docs/BLOCKING_CRITERIA.md`（六条），命中任一条即整题不达标，不做部分给分。

## 平台五条验收的逐条对应

### AC1

- 原句：一道完整的「电路仿真·Visual Coding 物理与工程仿真·困难」题：原始需求、输入素材、参考成品、rubric 四部分齐全，放一个目录/仓库。
- 落点：01_requirement/、02_input/、03_reference/、04_rubric/ 四个一级目录同处一仓，另有 05_license/、run.sh、evidence/，README.md 顶部即目录树
- 核法：仓根执行 find . -maxdepth 2 -type d | sort：四个目录与 05_license/ 同时出现、逐个 ls 非空、README.md 目录树与 find 输出逐行一致

### AC2

- 原句：参考成品能在干净环境启动运行，与原始需求逐条对应，达可交付水准。
- 落点：03_reference/（Vite 5 + TypeScript 5 + Canvas 2D），npm ci && npm run build && npm run preview；对应关系写在 docs/REQUIREMENT_MAP.md
- 核法：新目录解开按 README.md 五步执行，bash run.sh 退出码 0、末行 RESULT: PASS，日志存 evidence/run_clean_clone.log，另附 1280×800 与 768×1024 两张截图

### AC3

- 原句：rubric 对视觉、功能、定量结果各有可判定（是/否）的达标条件。
- 落点：20 条 rubric 分视觉 6 条、功能 10 条、定量 4 条，每条五字段齐全，见 04_rubric/rubric.json（与 docs/RUBRIC.md 同源生成）
- 核法：cd 03_reference && tsx tools/check_rubric.ts 断言三面都有条目、每条五字段齐全、判定方法非空、期望值含可判数值，并打印各维度条数（6／10／4）

### AC4

- 原句：附素材来源与授权说明（覆盖训练并允许改写）。
- 落点：05_license/授权说明.md 逐件写明来源与授权原句；05_license/依赖许可证清单.md 列第三方依赖的名称、版本、许可证、原文链接；授权原句同时写进 01_requirement/原始需求.md 合规段
- 核法：读该文档与清单，核对四项齐全（名称/版本/许可证/原文链接），并确认 01_requirement/原始需求.md 合规段的授权原句与 05_license/授权说明.md 一字不差

### AC5

- 原句：属指定场景与题型，不与其他单重复。
- 落点：题型声明为「Visual Coding 物理与工程仿真」、场景为「电路仿真·困难」、仿真对象为集总参数电路网表的 MNA 节点分析与 RC／RLC 暂态响应，写在 01_requirement/原始需求.md 首段
- 核法：与同族其他单比对目录树、CSV 表头与基线键，无同名素材、无同字段集、无同基线键；对照表见 evidence/SIBLING_DIFF.md（题型／场景／素材名／字段数／基线键／断言编号六列）

