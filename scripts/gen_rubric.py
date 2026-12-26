#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""13583 题包 · rubric 与需求映射的唯一来源（单源生成器）。

一次运行产出五份文件，保证「同源」：
  04_rubric/rubric.json      机器可读的 20 条 rubric + 五条验收对应
  04_rubric/rubric.md        20 条人读版（与 docs/RUBRIC.md 逐字一致）
  docs/RUBRIC.md             同上 + 开头判定原则
  docs/REQUIREMENT_MAP.md    需求 R01–R20 → 实现落点 / 断言编号
  01_requirement/验收口径.md  需求口径 + 双向映射 + 四条修改边界

改任何一条判据只改本文件，重跑即同步；不允许手改上述五份产出。

用法：python3 scripts/gen_rubric.py [--check]
      --check 只比对不写盘（文件不一致即非零退出）。
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)

TASK_ID = "13583"
TITLE = "电路仿真 · Visual Coding 物理与工程仿真 · 困难"

# ── 20 条 rubric（编号 / 维度 / 条目 / 判定方法 / 期望值 / 通过条件） ──────────────
# 逐条取自标书 7.1；auto=False 表示目检项（V2、V6），各附一张对照截图。
RUBRIC = [
    # 视觉 6 条
    dict(id="V1", dim="视觉", title="参数面板与画布布局",
         method="1280×800 截图量取元素外框（Playwright 用例 V1 自动版）",
         expect="面板宽 320 像素、主画布 960×540、四条滑块纵向等距 12 像素、无横向滚动条",
         cond="四项数值全部落在容差内（面板 320±1、画布 960×540 精确、滑块间距 12±1.5）",
         auto=True, test="tests/visual.spec.ts::V1"),
    dict(id="V2", dim="视觉", title="坐标系与背景网格",
         method="与参考稿 01_仿真台.svg 目检比对，对照截图 evidence/screenshots/1280x800_full.png",
         expect="横轴 0 至 6 毫秒、纵轴 0 至 6 伏、每格 0.5 毫秒 × 1 伏共 12 × 6 格、零电平线标注",
         cond="刻度集合等于 xTicksMs(13 点：0…6 步长 0.5) 与 yTicksV(7 点：0…6 步长 1)，零电平线存在",
         auto=False, test="目检：evidence/screenshots/1280x800_full.png"),
    dict(id="V3", dim="视觉", title="波形与 τ 标记",
         method="暂停在 τ 交点所在帧，量已走段线宽/未走段虚线/阈值线/交点圆点（Playwright 用例 V3 自动版）",
         expect="已走段 2 像素实线、未走段虚线、63.2% 阈值横线、交点 6 像素圆点并贴 τ 读数",
         cond="已走段线宽 2±0.6 px、未走段 dasharray 非空、阈值线存在、圆点 6±1 px、τ 文本落在 0.99–1.01 ms",
         auto=True, test="tests/visual.spec.ts::V3"),
    dict(id="V4", dim="视觉", title="KCL 残差曲线",
         method="取默认参数看曲线（Playwright 用例 V4 自动版）",
         expect="残差曲线与 1×10⁻⁹ 参考线同屏，纵轴对数刻度 10⁻¹⁸…10⁻⁸ 并标安培，点数等于采样点数",
         cond="对数刻度 11 档、参考线 1 条且值 1e-9、曲线点数 = 100",
         auto=True, test="tests/visual.spec.ts::V4"),
    dict(id="V5", dim="视觉", title="768 宽度排布",
         method="768×1024 截图（Playwright 用例 V5 自动版），对照 evidence/screenshots/768x1024_full.png",
         expect="面板堆到画布上方、四条滑块两列排布、无横向滚动条",
         cond="面板 top < 画布 top、R 与 C 同行、L 与 V 同行、scrollWidth ≤ clientWidth + 1",
         auto=True, test="tests/visual.spec.ts::V5"),
    dict(id="V6", dim="视觉", title="误差表视觉",
         method="与参考稿 02_波形与误差表.svg 目检比对，对照截图 evidence/screenshots/1280x800_full.png",
         expect="表头三行说明齐全、超阈行标红、表末有失败计数位",
         cond="三行说明（步长/积分方法/τ 阈值）齐、阈值 0.1%、失败计数位显示 0",
         auto=False, test="目检：evidence/screenshots/1280x800_full.png"),
    # 功能 10 条
    dict(id="F1", dim="功能", title="四参数即时重算",
         method="依次改电阻、电容、电感、源电压，量同步重算耗时（Playwright 用例 F1）",
         expect="读数与波形在 100 毫秒内更新，四条滑块互不串值",
         cond="单次重算 < 100 ms、改 R 后 c/l/v 不变、τ 读数 = 1.500 ms 与 0.750 ms",
         auto=True, test="tests/functional.spec.ts::F1"),
    dict(id="F2", dim="功能", title="时间缩放不改 dt",
         method="同参数分别跑 0.25×/0.5×/1×/2×，比对采样序列（Playwright 用例 F2）",
         expect="两条采样序列逐点全等（时间戳、节点电压与支路电流 3 列），帧数成反比、总步数 2400 不变",
         cond="dt = 2.5e-6 不变、四档 samples JSON 逐字相等、steps = 2400、f(1×)/f(2×) ∈ (1.8, 2.2)",
         auto=True, test="tests/functional.spec.ts::F2"),
    dict(id="F3", dim="功能", title="播放、暂停、重置、单步",
         method="逐个点按钮（Playwright 用例 F3）",
         expect="单步一次前进 24 步、暂停期间步数不增、重置后时间归零而参数不变",
         cond="步数 0→24/2400、playedIndex 暂停后两次读数相等、重置后 r_ohm 仍为 1200",
         auto=True, test="tests/functional.spec.ts::F3"),
    dict(id="F4", dim="功能", title="τ 拟合与节点电压",
         method="与闭式解比对（Playwright 用例 F4）",
         expect="节点电压与支路电流相对误差 ≤1×10⁻⁴、τ 拟合相对误差 ≤1×10⁻³，页面读数与内部值一致",
         cond="12 行 maxRel ≤ 1e-4 且 KCL 残差 ≤ 1e-9、|τ_fit−τ|/τ ≤ 1e-3、最近步点值 > 0.00101、读数 1.000 ms/5.000 V/3.160 V/5.000 mA",
         auto=True, test="tests/functional.spec.ts::F4"),
    dict(id="F5", dim="功能", title="积分方法开关与阶梯振铃",
         method="梯形法与后向欧拉各跑四档步长（Playwright 用例 F5）",
         expect="梯形法观测阶落在 1.8 至 2.2、后向欧拉落在 0.8 至 1.2，切换方法后波形无非物理振铃",
         cond="trap 三档 order ∈ (1.8, 2.2)、be 三档 order ∈ (0.8, 1.2)、末档 trap 误差 < be 误差/5、切 be 后 100 点单调不降",
         auto=True, test="tests/functional.spec.ts::F5"),
    dict(id="F6", dim="功能", title="激励与固定种子",
         method="同种子跑两次、再换种子跑一次（Playwright 用例 F6）",
         expect="同种子 100 点序列逐点一致，换种子结果不同；step/pulse/pl 三种激励可切换并可导出读回",
         cond="seed = 20261224、两次 100 点序列逐字相等、换种子不同、末点 step>4.5 / pulse<1.0 / pl 来自 stimulus.csv",
         auto=True, test="tests/functional.spec.ts::F6"),
    dict(id="F7", dim="功能", title="地址栏五参数可分享",
         method="改参数后复制链接新开页（Playwright 用例 F7）",
         expect="5 个参数（r/c/l/v/scale）回填、画面一致；缺省回默认，非法值给提示",
         cond="?r=1500&c=0.5&l=0&v=4&scale=2 全部回填、改 R 后 URL 含 r=800、新页读数 0.400 ms、非法值 3 条提示且含「不是数字」",
         auto=True, test="tests/functional.spec.ts::F7"),
    dict(id="F8", dim="功能", title="导出 CSV",
         method="点导出后核对文件（Playwright 用例 F8）",
         expect="六列列序固定、12 行、行数与页面显示一致、行尾 LF、无 BOM",
         cond="表头逐字等于「电阻(Ω),电容(µF),电感(mH),闭式时间常数(ms),拟合时间常数(ms),相对误差」、13 行、无 CR、首字节非 0xEF、逐格与页面一致",
         auto=True, test="tests/functional.spec.ts::F8"),
    dict(id="F9", dim="功能", title="闭式对照面板",
         method="打开对照面板（Playwright 用例 F9）",
         expect="闭式值、数值、相对误差三列齐全；L = 0 展示三条公式文本，L > 0 标注无闭式 τ 并给出 ζ 与 Mp 公式",
         cond="RC 三行且含 τ / v(6 ms) / v(0)、公式含「τ = R·C」与「exp(−t/τ)」；L>0 时 τ 含「无闭式」、公式含 ζ 与 Mp、行含「超调量」；RL 首行含 L/R",
         auto=True, test="tests/functional.spec.ts::F9"),
    dict(id="F10", dim="功能", title="非法输入与空态",
         method="取 R = 0、C = 0 与 V < 0（Playwright 用例 F10）",
         expect="3 种非法组合各给明确提示并含「时间常数无定义」，不白屏，控制台零报错",
         cond="R=0 整单拒绝且提示含「时间常数无定义」与「未改动」、C=0 提示含「C 必须大于 0」、V<0 提示含「源电压必须大于 0」、空态读数占位符「—」、网格 20 刻度",
         auto=True, test="tests/functional.spec.ts::F10"),
    # 定量 4 条
    dict(id="Q1", dim="定量", title="12 行时间常数误差表",
         method="与 baseline/circuit_baseline.json 逐行比对（Playwright 用例 Q1 + tools/oracle.py --check）",
         expect="每行 τ 相对误差 ≤1×10⁻³，行序与 sweep.csv 一致，失败计数为 0",
         cond="12 行 rel_err ≤ 1e-3（基线最坏 3.4795e-4）、行序同 sweep.csv、失败计数 0",
         auto=True, test="tests/quantitative.spec.ts::Q1"),
    dict(id="Q2", dim="定量", title="节点电压与支路电流独立复算",
         method="与 tools/oracle.py 输出比对（oracle 步长 0.25 微秒，比前端细 10 倍）",
         expect="节点电压与支路电流相对误差不超过 0.5%",
         cond="12 个工况 maxRel ≤ 5e-3（实测最坏 1.584e-4）、maxRes ≤ 1e-9",
         auto=True, test="tests/quantitative.spec.ts::Q2"),
    dict(id="Q3", dim="定量", title="KCL 残差与步长收敛阶",
         method="读采样残差与四档步长误差（Playwright 用例 Q3 + tools/oracle.py --check）",
         expect="全部节点残差 ≤1×10⁻⁹ 安；梯形法观测阶 2.0 ± 0.2；步长加倍误差降到 1/4",
         cond="kcl_max ≤ 1e-9（实测 6.73e-16）、四档 err 比值 ≈4、order ≈2.0、be_order ∈ (0.8,1.2)",
         auto=True, test="tests/quantitative.spec.ts::Q3"),
    dict(id="Q4", dim="定量", title="性能预算",
         method="本机预构建 preview 下计时（1280×800、headless Chromium、固定窗口取中位）",
         expect="FPS 中位数 ≥ 55、单步 ≤ 0.08 毫秒、整段 2000 步 ≤ 0.2 秒",
         cond="fpsMedian ≥ 55、singleStepMs ≤ 0.08、fullRunMs ≤ 200",
         auto=True, test="tests/quantitative.spec.ts::Q4"),
]

# ── 20 条需求（R01–R20）：原句（逐字摘自三轮需求）/ 落点（文件::函数）/ 断言编号 ─────────
REQ = [
    dict(id="R01", rnd=1, text="参数面板四滑块：电阻 R 200–2400 欧步长 10 默认 1000，电容 C 0.1–2.2 微法步长 0.1 默认 1.0，电感 L 0–200 毫亨步长 1 默认 0，源电压 V 1–12 伏步长 0.1 默认 5.0；三条预设工况一键套用",
         where="03_reference/src/ui/params.ts::parseParams / src/ui/app.ts::applyPreset / index.html(#sl-r,#sl-c,#sl-l,#sl-v,#preset-rc,#preset-rl,#preset-rlc)",
         ids=["V1", "F9"]),
    dict(id="R02", rnd=1, text="每条滑块右侧显示当前数值与单位；参数改动后重算耗时不超过 100 毫秒",
         where="03_reference/src/ui/app.ts::onSliderInput / src/engine/engine.ts::snapshot",
         ids=["F1"]),
    dict(id="R03", rnd=1, text="时间—电压坐标：横轴 0 至 6 毫秒、纵轴 0 至 6 伏，背景 12 × 6 等距网格（每格 0.5 毫秒 × 1 伏），原点在左下角，零电平线为 v = 0",
         where="03_reference/src/render/waveform.ts::waveGeo / src/render/canvas.ts::drawGrid",
         ids=["V2"]),
    dict(id="R04", rnd=1, text="实时波形：已走过的部分以 2 像素实线画到当前时刻，未走完的部分以虚线预告完整波形",
         where="03_reference/src/render/waveform.ts::drawWaveform",
         ids=["V3"]),
    dict(id="R05", rnd=1, text="63.2% 阈值横线与交点标记，交点旁贴时间常数读数；节点电压与支路电流读数贴在标记旁",
         where="03_reference/src/render/waveform.ts::drawTauMarker / src/render/canvas.ts::drawMarkerOverlay",
         ids=["V3"]),
    dict(id="R06", rnd=1, text="时间常数 τ、稳态值 V_ss、超调量 Mp 各保留 3 位有效数字，单位随参数切换；对照面板并列三列（闭式值、数值解、相对误差），L = 0 按 τ = R·C 与 v_C(t) 闭式并展示公式，L > 0 标注无闭式 τ 并给 ζ 与 Mp 公式",
         where="03_reference/src/ui/format.ts::fmtTau / src/model/analytic.ts::rcClosed / rlcClosed / src/ui/app.ts::compareRows / formulaHtml",
         ids=["F9", "F4"]),
    dict(id="R07", rnd=1, text="播放／暂停／重置；重置后参数保持当前值、时间归零；单步一次前进 24 步（0.06 毫秒）",
         where="03_reference/src/ui/app.ts::play / pause / stepOnce / reset / src/integrate/accumulator.ts::stepFrame",
         ids=["F3"]),
    dict(id="R08", rnd=1, text="时间推进用固定步长 2.5 微秒，渲染循环只负责按累计时间取整步数，不按帧长直接积分",
         where="03_reference/src/integrate/accumulator.ts::advance / stepFrame / src/engine/engine.ts::run",
         ids=["F3", "F2"]),
    dict(id="R09", rnd=1, text="τ 必须在对 63.2% 阈值的穿越区间上做线性插值求得，不得直接取最接近的一个步点",
         where="03_reference/src/sample/taufit.ts::interpolateCrossing / fitTau（nearestStepTau 作反例对照）",
         ids=["F4", "Q1"]),
    dict(id="R10", rnd=1, text="L = 0 时节点电压与闭式解的相对误差不超过 0.01%",
         where="03_reference/src/model/analytic.ts::rcClosed / src/engine/engine.ts::precision / src/sample/kcl.ts::probeAnalytic",
         ids=["F4", "Q2"]),
    dict(id="R11", rnd=2, text="电感按梯形法伴随模型进入 MNA（G_eq = 2L/h、等效电流源 I_eq），二阶网表由同一套 MNA 求解；阻尼比 ζ = (R/2)·√(C/L) 与超调量 Mp = exp(−πζ/√(1−ζ²)) 在面板给出闭式对照；L = 0 时必须与第一轮的 RC 对照结果逐位一致",
         where="03_reference/src/model/mna.ts::assembleBase / solveStep / src/model/analytic.ts::rlcClosed / src/integrate/trap.ts / be.ts",
         ids=["F5", "F9"]),
    dict(id="R12", rnd=2, text="每个未知节点的 KCL 残差随时间的曲线，纵轴为安培并取对数刻度；理想元件下残差应贴底在 1×10⁻⁹ 以下；每次装配 MNA 后残差必须现算；每 0.06 毫秒记一个采样点（每 24 步一点），6 毫秒整段对应 100 个采样点，少于 80 判为采样丢步",
         where="03_reference/src/sample/kcl.ts::residualFromCurrents / maxResidual / maxResidualRecomputed / src/render/kclChart.ts::drawKcl",
         ids=["V4", "Q3"]),
    dict(id="R13", rnd=2, text="时间缩放四档（0.25×、0.5×、1×、2×）：缩放只改每帧推进的步数、不改 dt；同一组参数下 1× 与 2× 的采样序列必须逐点一致，否则判为把时间缩放错写成了步长缩放",
         where="03_reference/src/integrate/accumulator.ts::stepsPerFrame / advanceByScale / src/engine/engine.ts::run",
         ids=["F2"]),
    dict(id="R14", rnd=2, text="分段线性激励按固定种子 xorshift32 生成，每 0.06 毫秒取一帧并落盘；激励序列与采样序列都要能导出再读回，读回后与内存中的序列逐点一致",
         where="03_reference/src/sample/generator.ts::xorshift32 / generateStimulus / src/sample/stimulus.ts / src/ui/exportCsv.ts::roundTrip",
         ids=["F6"]),
    dict(id="R15", rnd=3, text="r、c、l、v、scale 五个查询参数写进地址栏；刷新或把链接发给同事打开，参数与画面保持一致；参数缺失或非法时回默认并给出提示，不静默出错",
         where="03_reference/src/ui/params.ts::readQuery / writeQuery / validateParams",
         ids=["F7"]),
    dict(id="R16", rnd=3, text="导出当前参数与 12 行误差表，列序固定为电阻、电容、电感、闭式时间常数、拟合时间常数、相对误差；行数与页面显示行数一致",
         where="03_reference/src/ui/exportCsv.ts::errorCsv / sampleCsv / stimulusCsv",
         ids=["F8"]),
    dict(id="R17", rnd=3, text="1280×800 与 768×1024 两个视口下都不出现横向滚动条；768 宽度下参数面板改为画布上方堆叠",
         where="03_reference/src/styles.css（@media max-width:1024px）",
         ids=["V1", "V5"]),
    dict(id="R18", rnd=3, text="性能预算：FPS 不低于 55；单步耗时不超过 0.08 毫秒；名义时长 5 毫秒（2,000 步）的整段积分不超过 0.2 秒；控制台零报错",
         where="03_reference/src/engine/engine.ts::perf / src/ui/app.ts::tickLoop / tests/helpers.ts::expectNoConsoleErrors",
         ids=["Q4"]),
    dict(id="R19", rnd=3, text="误差表内置：表头写明所用步长、积分方法与误差阈值；12 行电阻逐行给出闭式时间常数、拟合时间常数与相对误差，阈值 0.1%，超过即整行标红并在表格末尾给出失败计数",
         where="03_reference/src/ui/app.ts::renderErrorTable / src/ui/exportCsv.ts::errorCsv / baseline/circuit_baseline.json(sweep)",
         ids=["V6", "Q1"]),
    dict(id="R20", rnd=3, text="模型只覆盖集总参数线性时不变网表（电阻、电感、电容与理想独立源）；R = 0、C = 0、V ≤ 0 等非法组合整单拒绝并给出「时间常数无定义」提示，不白屏、控制台零报错",
         where="03_reference/src/model/netlist.ts::buildNetlist / checkNetlist / src/ui/params.ts::validateParams / src/ui/app.ts::setState",
         ids=["F10"]),
]

# ── 平台五条验收（逐字原句 + 落点 + 核法），取自标书 7.3 ────────────────────────
AC = [
    dict(id="AC1",
         text="一道完整的「电路仿真·Visual Coding 物理与工程仿真·困难」题：原始需求、输入素材、参考成品、rubric 四部分齐全，放一个目录/仓库。",
         where="01_requirement/、02_input/、03_reference/、04_rubric/ 四个一级目录同处一仓，另有 05_license/、run.sh、evidence/，README.md 顶部即目录树",
         check="仓根执行 find . -maxdepth 2 -type d | sort：四个目录与 05_license/ 同时出现、逐个 ls 非空、README.md 目录树与 find 输出逐行一致"),
    dict(id="AC2",
         text="参考成品能在干净环境启动运行，与原始需求逐条对应，达可交付水准。",
         where="03_reference/（Vite 5 + TypeScript 5 + Canvas 2D），npm ci && npm run build && npm run preview；对应关系写在 docs/REQUIREMENT_MAP.md",
         check="新目录解开按 README.md 五步执行，bash run.sh 退出码 0、末行 RESULT: PASS，日志存 evidence/run_clean_clone.log，另附 1280×800 与 768×1024 两张截图"),
    dict(id="AC3",
         text="rubric 对视觉、功能、定量结果各有可判定（是/否）的达标条件。",
         where="20 条 rubric 分视觉 6 条、功能 10 条、定量 4 条，每条五字段齐全，见 04_rubric/rubric.json（与 docs/RUBRIC.md 同源生成）",
         check="cd 03_reference && tsx tools/check_rubric.ts 断言三面都有条目、每条五字段齐全、判定方法非空、期望值含可判数值，并打印各维度条数（6／10／4）"),
    dict(id="AC4",
         text="附素材来源与授权说明（覆盖训练并允许改写）。",
         where="05_license/授权说明.md 逐件写明来源与授权原句；05_license/依赖许可证清单.md 列第三方依赖的名称、版本、许可证、原文链接；授权原句同时写进 01_requirement/原始需求.md 合规段",
         check="读该文档与清单，核对四项齐全（名称/版本/许可证/原文链接），并确认 01_requirement/原始需求.md 合规段的授权原句与 05_license/授权说明.md 一字不差"),
    dict(id="AC5",
         text="属指定场景与题型，不与其他单重复。",
         where="题型声明为「Visual Coding 物理与工程仿真」、场景为「电路仿真·困难」、仿真对象为集总参数电路网表的 MNA 节点分析与 RC／RLC 暂态响应，写在 01_requirement/原始需求.md 首段",
         check="与同族其他单比对目录树、CSV 表头与基线键，无同名素材、无同字段集、无同基线键；对照表见 evidence/SIBLING_DIFF.md（题型／场景／素材名／字段数／基线键／断言编号六列）"),
]

BLOCKING = [
    ("B1", "τ 不插值而直接取最近步点",
     "03_reference/src/sample/taufit.ts::fitTau 里把 interpolateCrossing 换成 nearestStepTau",
     "F4（nearest > 0.00101）、Q1（12 行 rel_err 整列超 1×10⁻³）",
     "evidence/mutant_M2.txt"),
    ("B2", "时间缩放改动 dt（把 dt 乘缩放系数）",
     "03_reference/src/integrate/accumulator.ts 里对 dt 乘 scale",
     "F2（1× 与 2× 采样序列不再逐点一致）",
     "evidence/mutant_M5.txt"),
    ("B3", "步长不是 2.5 微秒，或梯形法退成后向欧拉导致误差与阶数超阈",
     "03_reference/src/integrate/trap.ts 的梯形权重退成 be 权重；dt 改值",
     "Q3（观测阶落到 1.0）、F4（相对误差超 1×10⁻⁴）",
     "evidence/mutant_M1.txt"),
    ("B4", "激励使用未固定的随机源（丢掉 xorshift32 固定种子）",
     "03_reference/src/sample/generator.ts 里把 xorshift32 结果换成 Math.random()",
     "F6（同种子两次激励序列不一致）",
     "evidence/mutant_M6.txt"),
    ("B5", "误差表用硬编码常量冒充现算（或 τ 公式写错导致整列超阈）",
     "03_reference/src/model/analytic.ts 的 τ 公式写成 2·R·C；直接写死误差列常量同理",
     "Q1（误差列整列超阈）、F9（闭式值列与公式文本不一致）",
     "evidence/mutant_M7.txt"),
    ("B6", "控制台报错或页面白屏",
     "任意运行期异常（tests/helpers.ts::expectNoConsoleErrors 对 console.error/pageerror/requestfailed 全收）",
     "F1–F10 末尾 expectNoConsoleErrors 断言失败；V1 画布像素统计为 0",
     "evidence/run.log（空态与非法输入段）"),
]

AUTH_SENTENCE = (
    "本包内的数值素材、参考稿、代码与文档由出题方自产，授权可用于模型训练与评测，"
    "允许改写、加工与再发布；第三方依赖按其原许可证使用，许可证原文随包附上。"
)

MOD_RULES = [
    ("免费改", "按评审意见对既有文档、断言、脚本、样式的修正，范围在二十条需求之内，不限次数到验收通过为止。"),
    ("协商改", "新增一条需求（例如再加一条残差参考线或再加一个预设网表），按新增规模另议工期，不改报价。"),
    ("不做", "9.4 六条不含项内的任何内容（模型扩展、写入与服务端、数据采集、第三方付费素材、生产部署、跨机器性能外推）。"),
    ("改动留痕", "任何改动都要重跑八步自检并在 evidence/ 留新日志，不口头承诺。"),
]


def rubric_md() -> str:
    out = []
    out.append("# 13583 题包 · 验收 rubric（20 条）\n")
    out.append("**判定原则：等价实现同样必须通过。** 任何按 `01_requirement/` 实现并通过本表 20 条判定的写法都算达标，"
               "评审不得以「与参考成品写法不同」为由判否。\n")
    out.append("**本文件与 `04_rubric/rubric.json` 由 `scripts/gen_rubric.py` 同源生成**，改判据只改生成器，不允许两份说法不一致。\n")
    out.append("- 视觉 6 条（V1–V6，其中 V2、V6 为目检项）")
    out.append("- 功能 10 条（F1–F10，全部可由 Playwright 断言机械判定）")
    out.append("- 定量 4 条（Q1–Q4，阈值随 `03_reference/baseline/circuit_baseline.json` 的 meta 给出）\n")
    out.append("| 编号 | 维度 | 条目 | 判定方法 | 期望值 | 通过条件 | 自动化 | 断言落点 |")
    out.append("|---|---|---|---|---|---|---|---|")
    for r in RUBRIC:
        out.append("| %s | %s | %s | %s | %s | %s | %s | `%s` |" % (
            r["id"], r["dim"], r["title"], r["method"], r["expect"], r["cond"],
            "是" if r["auto"] else "否（目检）", r["test"]))
    out.append("")
    out.append("## 判定口径说明\n")
    out.append("1. 每条只判「是／否」，不设「基本达标」；数值项按随包基线文件的阈值判定，容差写在「通过条件」列。")
    out.append("2. Q1–Q3 比的是 `03_reference/baseline/circuit_baseline.json`，基线由 `03_reference/tools/oracle.py --write` 现算写盘、"
               "`--check` 重算逐键比对，不是手写常量；改素材就得重算，算不回来断言即失败。")
    out.append("3. 20 条里 18 条自动化（`npx playwright test` 18 个用例逐条对应），V2 与 V6 为目检项，各附对照截图。")
    out.append("4. 一票否决项见 `docs/BLOCKING_CRITERIA.md`（六条），命中任一条即整题不达标，不做部分给分。")
    out.append("")
    out.append("## 平台五条验收的逐条对应\n")
    for a in AC:
        out.append("### %s\n" % a["id"])
        out.append("- 原句：%s" % a["text"])
        out.append("- 落点：%s" % a["where"])
        out.append("- 核法：%s\n" % a["check"])
    return "\n".join(out) + "\n"


def map_md() -> str:
    out = []
    out.append("# 需求逐条落点表（R01–R20 ↔ 断言编号）\n")
    out.append("**双向覆盖：任一需求行至少对应一条 rubric，任一 rubric 至少反查回一行需求。**"
               "本表由 `scripts/gen_rubric.py` 生成，`03_reference/tools/check_requirement_map.ts` 机械校验。\n")
    out.append("| 需求编号 | 轮次 | 需求原句（逐字摘录） | 实现落点（文件::函数） | 断言编号 |")
    out.append("|---|---|---|---|---|")
    for r in REQ:
        out.append("| %s | 第%d轮 | %s | %s | %s |" % (
            r["id"], r["rnd"], r["text"], r["where"], " / ".join(r["ids"])))
    out.append("")
    out.append("## 反查（rubric → 需求）\n")
    out.append("| 断言编号 | 反查需求 |")
    out.append("|---|---|")
    for r in RUBRIC:
        hits = [q["id"] for q in REQ if r["id"] in q["ids"]]
        out.append("| %s | %s |" % (r["id"], " / ".join(hits)))
    return "\n".join(out) + "\n"


def acceptance_md() -> str:
    out = []
    out.append("# 验收口径（三轮需求压成一张表 + 四条修改边界）\n")
    out.append("本文件是 `04_rubric/rubric.json` 的上游：左列是三轮需求原句（逐字摘录，编号 R01–R20），"
               "中列是实现落点（文件与函数名），右列是断言编号或目检判据；两套编号一行一对，双向覆盖由 "
               "`03_reference/tools/check_requirement_map.ts` 断言（缺一即非零退出）。\n")
    out.append("## 第一轮：一屏四区与三条硬约束（R01–R10）\n")
    out.append("| 编号 | 需求原句 | 实现落点 | 断言编号 |")
    out.append("|---|---|---|---|")
    for r in REQ:
        if r["rnd"] == 1:
            out.append("| %s | %s | `%s` | %s |" % (r["id"], r["text"], r["where"], " / ".join(r["ids"])))
    out.append("\n## 第二轮：电感与二阶暂态、KCL 残差、时间缩放、激励与单步（R11–R14）\n")
    out.append("| 编号 | 需求原句 | 实现落点 | 断言编号 |")
    out.append("|---|---|---|---|")
    for r in REQ:
        if r["rnd"] == 2:
            out.append("| %s | %s | `%s` | %s |" % (r["id"], r["text"], r["where"], " / ".join(r["ids"])))
    out.append("\n## 第三轮：分享、导出、响应式、性能、误差表、边界（R15–R20）\n")
    out.append("| 编号 | 需求原句 | 实现落点 | 断言编号 |")
    out.append("|---|---|---|---|")
    for r in REQ:
        if r["rnd"] == 3:
            out.append("| %s | %s | `%s` | %s |" % (r["id"], r["text"], r["where"], " / ".join(r["ids"])))
    out.append("")
    out.append("## 反复确认不发散的口径（一票否决项，详见 docs/BLOCKING_CRITERIA.md）\n")
    for bid, what, _, killed, ev in BLOCKING:
        out.append("- %s %s —— 被杀于 %s（`%s`）" % (bid, what, killed, ev))
    out.append("")
    out.append("## 委托方口吻里写死的边界\n")
    out.append("- 模型边界：只覆盖集总参数线性时不变网表（电阻、电感、电容与理想独立源），不含受控源、非线性二极管与晶体管、传输线与分布参数、三维布局与电磁场耦合。")
    out.append("- 运行边界：纯前端只读演示工具，不做账号登录、成绩记录、服务端存储，不采集任何学生数据。")
    out.append("- 验收方式：课程组三位教师各在自己的笔记本上按 `README.md` 走一遍三步启动与五步动作，任一台跑不通即视为未交付；不要求联网、不绑定浏览器版本，以近两年主流 Chromium 内核为准。")
    out.append("")
    out.append("## 修改边界（四条）\n")
    for k, v in MOD_RULES:
        out.append("- **%s**：%s" % (k, v))
    out.append("")
    out.append("## 不含项（六条，对应标书 9.4）\n")
    for i, t in enumerate([
        "不做模型扩展：不做受控源、非线性器件、传输线与分布参数、三维布局与电磁场耦合。",
        "不做写入与服务端：不接后端与数据库，不做账号登录与权限、成绩记录与班级管理、服务端存储。",
        "不采集数据：不埋点、不统计、不上报，不收集任何学生使用行为；素材全部合成。",
        "不含第三方付费素材：不用付费图库、字体、图标集；线条与元件符号用 Canvas 与内联 SVG 自绘。",
        "不含生产部署：不提供云服务器、域名、证书与 CI 配置；只交静态站点与一键复跑脚本。",
        "不做性能承诺的跨机器外推：性能预算只在本机预构建 preview 下按固定口径测量。",
    ], 1):
        out.append("%d. %s" % (i, t))
    return "\n".join(out) + "\n"


def blocking_md() -> str:
    out = []
    out.append("# 一票否决项（六条）\n")
    out.append("任意一条触发即判整题不达标，不做部分给分。每条给出落点、被杀断言与留证文件。\n")
    out.append("| 编号 | 一票否决项 | 落点（可复现的错法） | 被杀断言 | 留证 |")
    out.append("|---|---|---|---|---|")
    for bid, what, where, killed, ev in BLOCKING:
        out.append("| %s | %s | %s | %s | `%s` |" % (bid, what, where, killed, ev))
    out.append("")
    out.append("六条与 `04_rubric/rubric.json` 的对应：B1↔F4/Q1，B2↔F2，B3↔Q3/F4，B4↔F6，B5↔Q1/F9，B6↔F1–F10 末尾的控制台断言与 V1 画布像素统计。")
    return "\n".join(out) + "\n"


def build_json() -> dict:
    return dict(
        schema="rubric/1.0",
        task_id=TASK_ID,
        title=TITLE,
        generated_by="scripts/gen_rubric.py",
        note="本文件与 04_rubric/rubric.md、docs/RUBRIC.md、docs/REQUIREMENT_MAP.md、01_requirement/验收口径.md 同源生成，改判据只改生成器。",
        counts=dict(visual=6, functional=10, quantitative=4, total=20, auto=18, manual=2),
        items=[dict(id=r["id"], dimension=r["dim"], title=r["title"], method=r["method"],
                    expect=r["expect"], pass_condition=r["cond"], automated=r["auto"],
                    test=r["test"],
                    requirement_ids=[q["id"] for q in REQ if r["id"] in q["ids"]]) for r in RUBRIC],
        requirements=[dict(id=q["id"], round=q["rnd"], text=q["text"], where=q["where"], rubric_ids=q["ids"]) for q in REQ],
        acceptance=AC,
        blocking_criteria=[dict(id=b[0], item=b[1], where=b[2], killed_by=b[3], evidence=b[4]) for b in BLOCKING],
        authorization=AUTH_SENTENCE,
        modification_rules=[dict(kind=k, rule=v) for k, v in MOD_RULES],
    )


def outputs() -> dict:
    rmd = rubric_md()
    return {
        "04_rubric/rubric.json": json.dumps(build_json(), ensure_ascii=False, indent=2) + "\n",
        "04_rubric/rubric.md": rmd,
        "docs/RUBRIC.md": rmd,
        "docs/REQUIREMENT_MAP.md": map_md(),
        "01_requirement/验收口径.md": acceptance_md(),
        "docs/BLOCKING_CRITERIA.md": blocking_md(),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    bad = 0
    for rel, txt in outputs().items():
        fp = os.path.join(PKG, rel)
        os.makedirs(os.path.dirname(fp), exist_ok=True)
        if a.check:
            cur = open(fp, encoding="utf-8").read() if os.path.exists(fp) else None
            if cur != txt:
                print("OUT-OF-SYNC %s" % rel)
                bad += 1
            else:
                print("OK          %s (%d 字节)" % (rel, len(txt.encode("utf-8"))))
        else:
            open(fp, "w", encoding="utf-8").write(txt)
            print("WROTE       %s (%d 字节)" % (rel, len(txt.encode("utf-8"))))
    # 自检：双向覆盖
    ids = {r["id"] for r in RUBRIC}
    used = {i for q in REQ for i in q["ids"]}
    miss = ids - used
    if miss:
        print("rubric 未被任何需求行覆盖：%s" % sorted(miss))
        bad += 1
    unk = used - ids
    if unk:
        print("需求行引用了不存在的断言编号：%s" % sorted(unk))
        bad += 1
    if len(REQ) != 20 or len(ids) != 20:
        print("条数不符：需求行 %d，rubric %d" % (len(REQ), len(ids)))
        bad += 1
    print("checks: rubric=%d (视觉6/功能10/定量4) requirements=%d 自动化=%d 目检=%d"
          % (len(RUBRIC), len(REQ), sum(1 for r in RUBRIC if r["auto"]), sum(1 for r in RUBRIC if not r["auto"])))
    print("RESULT: %s" % ("PASS" if bad == 0 else "FAIL"))
    return 0 if bad == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
