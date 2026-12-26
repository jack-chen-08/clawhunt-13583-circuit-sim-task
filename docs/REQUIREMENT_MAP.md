# 需求逐条落点表（R01–R20 ↔ 断言编号）

**双向覆盖：任一需求行至少对应一条 rubric，任一 rubric 至少反查回一行需求。**本表由 `scripts/gen_rubric.py` 生成，`03_reference/tools/check_requirement_map.ts` 机械校验。

| 需求编号 | 轮次 | 需求原句（逐字摘录） | 实现落点（文件::函数） | 断言编号 |
|---|---|---|---|---|
| R01 | 第1轮 | 参数面板四滑块：电阻 R 200–2400 欧步长 10 默认 1000，电容 C 0.1–2.2 微法步长 0.1 默认 1.0，电感 L 0–200 毫亨步长 1 默认 0，源电压 V 1–12 伏步长 0.1 默认 5.0；三条预设工况一键套用 | 03_reference/src/ui/params.ts::parseParams / src/ui/app.ts::applyPreset / index.html(#sl-r,#sl-c,#sl-l,#sl-v,#preset-rc,#preset-rl,#preset-rlc) | V1 / F9 |
| R02 | 第1轮 | 每条滑块右侧显示当前数值与单位；参数改动后重算耗时不超过 100 毫秒 | 03_reference/src/ui/app.ts::onSliderInput / src/engine/engine.ts::snapshot | F1 |
| R03 | 第1轮 | 时间—电压坐标：横轴 0 至 6 毫秒、纵轴 0 至 6 伏，背景 12 × 6 等距网格（每格 0.5 毫秒 × 1 伏），原点在左下角，零电平线为 v = 0 | 03_reference/src/render/waveform.ts::waveGeo / src/render/canvas.ts::drawGrid | V2 |
| R04 | 第1轮 | 实时波形：已走过的部分以 2 像素实线画到当前时刻，未走完的部分以虚线预告完整波形 | 03_reference/src/render/waveform.ts::drawWaveform | V3 |
| R05 | 第1轮 | 63.2% 阈值横线与交点标记，交点旁贴时间常数读数；节点电压与支路电流读数贴在标记旁 | 03_reference/src/render/waveform.ts::drawTauMarker / src/render/canvas.ts::drawMarkerOverlay | V3 |
| R06 | 第1轮 | 时间常数 τ、稳态值 V_ss、超调量 Mp 各保留 3 位有效数字，单位随参数切换；对照面板并列三列（闭式值、数值解、相对误差），L = 0 按 τ = R·C 与 v_C(t) 闭式并展示公式，L > 0 标注无闭式 τ 并给 ζ 与 Mp 公式 | 03_reference/src/ui/format.ts::fmtTau / src/model/analytic.ts::rcClosed / rlcClosed / src/ui/app.ts::compareRows / formulaHtml | F9 / F4 |
| R07 | 第1轮 | 播放／暂停／重置；重置后参数保持当前值、时间归零；单步一次前进 24 步（0.06 毫秒） | 03_reference/src/ui/app.ts::play / pause / stepOnce / reset / src/integrate/accumulator.ts::stepFrame | F3 |
| R08 | 第1轮 | 时间推进用固定步长 2.5 微秒，渲染循环只负责按累计时间取整步数，不按帧长直接积分 | 03_reference/src/integrate/accumulator.ts::advance / stepFrame / src/engine/engine.ts::run | F3 / F2 |
| R09 | 第1轮 | τ 必须在对 63.2% 阈值的穿越区间上做线性插值求得，不得直接取最接近的一个步点 | 03_reference/src/sample/taufit.ts::interpolateCrossing / fitTau（nearestStepTau 作反例对照） | F4 / Q1 |
| R10 | 第1轮 | L = 0 时节点电压与闭式解的相对误差不超过 0.01% | 03_reference/src/model/analytic.ts::rcClosed / src/engine/engine.ts::precision / src/sample/kcl.ts::probeAnalytic | F4 / Q2 |
| R11 | 第2轮 | 电感按梯形法伴随模型进入 MNA（G_eq = 2L/h、等效电流源 I_eq），二阶网表由同一套 MNA 求解；阻尼比 ζ = (R/2)·√(C/L) 与超调量 Mp = exp(−πζ/√(1−ζ²)) 在面板给出闭式对照；L = 0 时必须与第一轮的 RC 对照结果逐位一致 | 03_reference/src/model/mna.ts::assembleBase / solveStep / src/model/analytic.ts::rlcClosed / src/integrate/trap.ts / be.ts | F5 / F9 |
| R12 | 第2轮 | 每个未知节点的 KCL 残差随时间的曲线，纵轴为安培并取对数刻度；理想元件下残差应贴底在 1×10⁻⁹ 以下；每次装配 MNA 后残差必须现算；每 0.06 毫秒记一个采样点（每 24 步一点），6 毫秒整段对应 100 个采样点，少于 80 判为采样丢步 | 03_reference/src/sample/kcl.ts::residualFromCurrents / maxResidual / maxResidualRecomputed / src/render/kclChart.ts::drawKcl | V4 / Q3 |
| R13 | 第2轮 | 时间缩放四档（0.25×、0.5×、1×、2×）：缩放只改每帧推进的步数、不改 dt；同一组参数下 1× 与 2× 的采样序列必须逐点一致，否则判为把时间缩放错写成了步长缩放 | 03_reference/src/integrate/accumulator.ts::stepsPerFrame / advanceByScale / src/engine/engine.ts::run | F2 |
| R14 | 第2轮 | 分段线性激励按固定种子 xorshift32 生成，每 0.06 毫秒取一帧并落盘；激励序列与采样序列都要能导出再读回，读回后与内存中的序列逐点一致 | 03_reference/src/sample/generator.ts::xorshift32 / generateStimulus / src/sample/stimulus.ts / src/ui/exportCsv.ts::roundTrip | F6 |
| R15 | 第3轮 | r、c、l、v、scale 五个查询参数写进地址栏；刷新或把链接发给同事打开，参数与画面保持一致；参数缺失或非法时回默认并给出提示，不静默出错 | 03_reference/src/ui/params.ts::readQuery / writeQuery / validateParams | F7 |
| R16 | 第3轮 | 导出当前参数与 12 行误差表，列序固定为电阻、电容、电感、闭式时间常数、拟合时间常数、相对误差；行数与页面显示行数一致 | 03_reference/src/ui/exportCsv.ts::errorCsv / sampleCsv / stimulusCsv | F8 |
| R17 | 第3轮 | 1280×800 与 768×1024 两个视口下都不出现横向滚动条；768 宽度下参数面板改为画布上方堆叠 | 03_reference/src/styles.css（@media max-width:1024px） | V1 / V5 |
| R18 | 第3轮 | 性能预算：FPS 不低于 55；单步耗时不超过 0.08 毫秒；名义时长 5 毫秒（2,000 步）的整段积分不超过 0.2 秒；控制台零报错 | 03_reference/src/engine/engine.ts::perf / src/ui/app.ts::tickLoop / tests/helpers.ts::expectNoConsoleErrors | Q4 |
| R19 | 第3轮 | 误差表内置：表头写明所用步长、积分方法与误差阈值；12 行电阻逐行给出闭式时间常数、拟合时间常数与相对误差，阈值 0.1%，超过即整行标红并在表格末尾给出失败计数 | 03_reference/src/ui/app.ts::renderErrorTable / src/ui/exportCsv.ts::errorCsv / baseline/circuit_baseline.json(sweep) | V6 / Q1 |
| R20 | 第3轮 | 模型只覆盖集总参数线性时不变网表（电阻、电感、电容与理想独立源）；R = 0、C = 0、V ≤ 0 等非法组合整单拒绝并给出「时间常数无定义」提示，不白屏、控制台零报错 | 03_reference/src/model/netlist.ts::buildNetlist / checkNetlist / src/ui/params.ts::validateParams / src/ui/app.ts::setState | F10 |

## 反查（rubric → 需求）

| 断言编号 | 反查需求 |
|---|---|
| V1 | R01 / R17 |
| V2 | R03 |
| V3 | R04 / R05 |
| V4 | R12 |
| V5 | R17 |
| V6 | R19 |
| F1 | R02 |
| F2 | R08 / R13 |
| F3 | R07 / R08 |
| F4 | R06 / R09 / R10 |
| F5 | R11 |
| F6 | R14 |
| F7 | R15 |
| F8 | R16 |
| F9 | R01 / R06 / R11 |
| F10 | R20 |
| Q1 | R09 / R19 |
| Q2 | R10 |
| Q3 | R12 |
| Q4 | R18 |
