# MANIFEST · 交付_13583 文件清单

生成时间：2026-12-27 00:54:46；由 `scripts/gen_manifest.py` 生成。

排除：`node_modules/`（52 包，离线随包）、`dist/`（可由 `run.sh` 重建）、`test-results/`。

## 一、目录汇总

| 顶层 | 文件数 | 字节 |
|---|---:|---:|
| `01_requirement` | 4 | 21638 |
| `02_input` | 10 | 41478 |
| `03_reference` | 59 | 409001 |
| `04_rubric` | 2 | 37941 |
| `05_license` | 53 | 519249 |
| `docs` | 6 | 44519 |
| `evidence` | 24 | 546498 |
| `scripts` | 16 | 143896 |
| `verification-artifacts` | 1 | 3245 |
| `（根文件）` | 4 | 24689 |
| **合计** | **179** | **1792154** |

## 二、关键文件

| 路径 | 字节 | 作用 |
|---|---:|---|
| `README.md` | 6311 | 首屏说明：一句话、目录树、分项复跑、判定口径、交付状态 |
| `RUN_LOG.md` | 10167 | 建包与验证流水（含未完成项与待办） |
| `run.sh` | 2797 | 一键复跑（构建 → 可复算校验 → 18 条用例 → 指纹清单） |
| `01_requirement/原始需求.md` | 6387 | 第一轮需求十条 + 五步验收动作 + 合规段（授权原句） |
| `01_requirement/需求演进_第2轮.md` | 2629 | 第二轮追加四条（电感二阶、KCL 残差、时间缩放、激励） |
| `01_requirement/需求演进_第3轮.md` | 2574 | 第三轮追加五条 + 边界收口 |
| `01_requirement/验收口径.md` | 10048 | R01–R20 逐条原句 / 落点 / 断言编号（生成器产出） |
| `02_input/design/01_仿真台.svg` | 10254 | 口径稿一：1280×800 布局与尺寸标注 |
| `02_input/design/02_波形与误差表.svg` | 6336 | 口径稿二：双纵轴、KCL 对数轴、误差表列序与超阈标红 |
| `02_input/design/03_768.svg` | 7291 | 口径稿三：768×1024 堆叠布局 |
| `02_input/docs/字段字典.md` | 5117 | 字段、单位、清洗底线、派生口径的唯一说明 |
| `02_input/scripts/gen_inputs.py` | 7996 | 素材生成脚本（种子 20261224，--verify 可复算） |
| `03_reference/index.html` | 6194 | 页面骨架（DOM 契约：滑块、画布、读数、误差表、对照表） |
| `03_reference/baseline/circuit_baseline.json` | 34472 | 数值基线：cases 12 / sweep 12 / rlc 11 / kcl 10 / meta 16 |
| `03_reference/src/main.ts` | 57 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/styles.css` | 8305 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/types.ts` | 1620 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/engine/engine.ts` | 8155 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/integrate/accumulator.ts` | 2296 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/integrate/be.ts` | 568 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/integrate/stepper.ts` | 3780 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/integrate/trap.ts` | 562 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/model/analytic.ts` | 3015 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/model/devices.ts` | 1305 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/model/mna.ts` | 7195 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/model/netlist.ts` | 3227 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/model/parseCases.ts` | 7938 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/render/canvas.ts` | 2851 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/render/kclChart.ts` | 3452 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/render/schematic.ts` | 4526 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/render/waveform.ts` | 4836 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/sample/generator.ts` | 1756 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/sample/kcl.ts` | 4011 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/sample/stimulus.ts` | 1768 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/sample/taufit.ts` | 5970 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/ui/app.ts` | 29893 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/ui/exportCsv.ts` | 4217 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/ui/format.ts` | 2655 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/src/ui/params.ts` | 4961 | 参考实现源码（model / integrate / sample / render / engine / ui 五层） |
| `03_reference/tests/functional.spec.ts` | 21119 | 18 条 Playwright 用例（functional 10 / quantitative 4 / visual 4） |
| `03_reference/tests/helpers.ts` | 12535 | 18 条 Playwright 用例（functional 10 / quantitative 4 / visual 4） |
| `03_reference/tests/quantitative.spec.ts` | 10250 | 18 条 Playwright 用例（functional 10 / quantitative 4 / visual 4） |
| `03_reference/tests/visual.spec.ts` | 8811 | 18 条 Playwright 用例（functional 10 / quantitative 4 / visual 4） |
| `03_reference/tools/check_requirement_map.ts` | 3676 | 需求 ↔ 断言双向覆盖校验 |
| `03_reference/tools/check_rubric.ts` | 4474 | rubric.json 机械校验（20 条、三维分布、五字段） |
| `03_reference/tools/oracle.py` | 29545 | 独立复算脚本（--check 逐键比对基线） |
| `03_reference/tools/probe_state.mjs` | 3172 | 契约探针（判 initial/empty 态为什么 blocked） |
| `03_reference/tools/smoke.mjs` | 2119 | 构建产物冒烟脚本（读 12 行工况、打印 τ） |
| `04_rubric/rubric.json` | 26336 | 机器可读 rubric（20 条 + 五条验收对应 + 授权原句） |
| `04_rubric/rubric.md` | 11605 | 人读 rubric（与 docs/RUBRIC.md 同源同内容） |
| `05_license/verify_log.txt` | 2054 | 干净目录复跑日志（run.sh 全流程输出） |
| `05_license/依赖许可证清单.md` | 7366 | 实测装上的 52 个第三方包与许可证、原文文件名 |
| `05_license/授权说明.md` | 3449 | 素材来源与总授权（授权原句在此与原始需求两处一致） |
| `05_license/licenses/assertion-error__2.0.1__license.txt` | 1108 | 第三方许可证原文 |
| `05_license/licenses/cac__6.7.14__license.txt` | 1117 | 第三方许可证原文 |
| `05_license/licenses/chai__5.3.3__license.txt` | 1082 | 第三方许可证原文 |
| `05_license/licenses/check-error__2.1.3__license.txt` | 1109 | 第三方许可证原文 |
| `05_license/licenses/debug__4.4.3__license.txt` | 1139 | 第三方许可证原文 |
| `05_license/licenses/deep-eql__5.0.2__license.txt` | 1109 | 第三方许可证原文 |
| `05_license/licenses/es-module-lexer__1.7.0__license.txt` | 1095 | 第三方许可证原文 |
| `05_license/licenses/esbuild__0.23.1__license_md.txt` | 1069 | 第三方许可证原文 |
| `05_license/licenses/estree-walker__3.0.3__license.txt` | 1126 | 第三方许可证原文 |
| `05_license/licenses/expect-type__1.4.0__license.txt` | 10760 | 第三方许可证原文 |
| `05_license/licenses/get-tsconfig__4.14.8__license.txt` | 1089 | 第三方许可证原文 |
| `05_license/licenses/jridgewell__sourcemap-codec__1.6.0__license.txt` | 1080 | 第三方许可证原文 |
| `05_license/licenses/loupe__3.2.1__license.txt` | 1102 | 第三方许可证原文 |
| `05_license/licenses/magic-string__0.30.21__license.txt` | 1051 | 第三方许可证原文 |
| `05_license/licenses/ms__2.1.3__license_md.txt` | 1079 | 第三方许可证原文 |
| `05_license/licenses/nanoid__3.3.20__license.txt` | 1095 | 第三方许可证原文 |
| `05_license/licenses/pathe__1.1.2__license.txt` | 2267 | 第三方许可证原文 |
| `05_license/licenses/pathval__2.0.1__license.txt` | 1096 | 第三方许可证原文 |
| `05_license/licenses/picocolors__1.1.1__license.txt` | 787 | 第三方许可证原文 |
| `05_license/licenses/playwright-core__1.49.1__license.txt` | 11601 | 第三方许可证原文 |
| `05_license/licenses/playwright__1.49.1__license.txt` | 11601 | 第三方许可证原文 |
| `05_license/licenses/playwright__test__1.49.1__license.txt` | 11601 | 第三方许可证原文 |
| `05_license/licenses/postcss__8.5.35__license.txt` | 1095 | 第三方许可证原文 |
| `05_license/licenses/resolve-pkg-maps__1.0.0__license.txt` | 1089 | 第三方许可证原文 |
| `05_license/licenses/rollup__4.71.1__license_md.txt` | 82517 | 第三方许可证原文 |
| `05_license/licenses/rollup__rollup-linux-x64-gnu__4.71.1__license_md.txt` | 82517 | 第三方许可证原文 |
| `05_license/licenses/siginfo__2.0.0__license.txt` | 744 | 第三方许可证原文 |
| `05_license/licenses/source-map-js__1.3.0__license.txt` | 1526 | 第三方许可证原文 |
| `05_license/licenses/std-env__3.10.0__licence.txt` | 1079 | 第三方许可证原文 |
| `05_license/licenses/tinybench__2.9.0__license.txt` | 1065 | 第三方许可证原文 |
| `05_license/licenses/tinyexec__0.3.2__license.txt` | 1065 | 第三方许可证原文 |
| `05_license/licenses/tinypool__1.1.1__license.txt` | 1209 | 第三方许可证原文 |
| `05_license/licenses/tinyrainbow__1.2.0__licence.txt` | 1065 | 第三方许可证原文 |
| `05_license/licenses/tinyspy__3.0.2__licence.txt` | 1065 | 第三方许可证原文 |
| `05_license/licenses/tsx__4.19.2__license.txt` | 1088 | 第三方许可证原文 |
| `05_license/licenses/types__estree__1.0.11__license.txt` | 1141 | 第三方许可证原文 |
| `05_license/licenses/types__node__22.10.2__license.txt` | 1141 | 第三方许可证原文 |
| `05_license/licenses/typescript__5.7.2__license_txt.txt` | 9197 | 第三方许可证原文 |
| `05_license/licenses/undici-types__6.20.0__license.txt` | 1090 | 第三方许可证原文 |
| `05_license/licenses/vite-node__2.1.8__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/vite__5.4.11__license_md.txt` | 162419 | 第三方许可证原文 |
| `05_license/licenses/vitest__2.1.8__license_md.txt` | 78418 | 第三方许可证原文 |
| `05_license/licenses/vitest__expect__2.1.8__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/vitest__mocker__2.1.8__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/vitest__pretty-format__2.1.9__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/vitest__runner__2.1.8__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/vitest__snapshot__2.1.8__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/vitest__spy__2.1.8__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/vitest__utils__2.1.8__license.txt` | 1076 | 第三方许可证原文 |
| `05_license/licenses/why-is-node-running__2.3.0__license.txt` | 1079 | 第三方许可证原文 |
| `docs/BLOCKING_CRITERIA.md` | 1967 | 五条一票否决的阻塞项 |
| `docs/REQUIREMENT_MAP.md` | 6909 | R01–R20 ↔ V/F/Q 双向覆盖表 |
| `docs/RUBRIC.md` | 11605 | 20 条 rubric 正本（与 04_rubric/rubric.md 一致） |
| `docs/素材说明.md` | 5619 | 素材来源、5 行脏数据、指纹与复算方法 |
| `evidence/SIBLING_DIFF.md` | 6051 | 与同族单 13470 的六列差异对照 |
| `evidence/determinism.txt` | 801 | 七项可复算校验输出 |
| `evidence/empty_run.txt` | 1051 | 空目录态探针输出（判 blocked） |
| `evidence/initial_run.txt` | 1047 | 初始态探针输出（无实现 ⇒ 判 blocked） |
| `evidence/mutant_M1.txt` | 13578 | 单个变异体实跑日志 |
| `evidence/mutant_M2.txt` | 10309 | 单个变异体实跑日志 |
| `evidence/mutant_M3.txt` | 11493 | 单个变异体实跑日志 |
| `evidence/mutant_M4.txt` | 17567 | 单个变异体实跑日志 |
| `evidence/mutant_M5.txt` | 5533 | 单个变异体实跑日志 |
| `evidence/mutant_M6.txt` | 7323 | 单个变异体实跑日志 |
| `evidence/mutant_M7.txt` | 5499 | 单个变异体实跑日志 |
| `evidence/mutant_M8.txt` | 7859 | 单个变异体实跑日志 |
| `evidence/mutants.json` | 7737 | 八个变异体实测记录（期望失败 / 实际失败 / 是否抓住） |
| `evidence/reference_run.txt` | 3744 | 参考成品 18 条用例实跑日志 |
| `evidence/sha256sums.txt` | 18025 | 全树指纹清单 |
| `evidence/variant_run.txt` | 3744 | 等价实现态实跑日志（alt1 已交付，18/18 通过） |
| `evidence/screenshots/1280_table.png` | 47363 | 目检与视口截图 |
| `evidence/screenshots/1280_wave.png` | 22341 | 目检与视口截图 |
| `evidence/screenshots/1280x800_full.png` | 118069 | 目检与视口截图 |
| `evidence/screenshots/768x1024_full.png` | 80271 | 目检与视口截图 |
| `evidence/screenshots/shots.json` | 2577 | 目检与视口截图 |
| `scripts/capture_shots.mjs` | 5583 | 目检截图与两档视口验收图 |
| `scripts/capture_shots.mjs.txt` | 5583 | 目检截图与两档视口验收图 |
| `scripts/collect_licenses.py` | 4546 | 依赖许可证清单与原文抄录 |
| `scripts/determinism_check.py` | 6853 | 七项可复算校验 |
| `scripts/gen_manifest.py` | 7703 | 本文件生成器 |
| `scripts/gen_rubric.py` | 34222 | rubric / 需求映射 / 验收口径 / 阻塞项的唯一生成器 |
| `scripts/run_matrix.py` | 14778 | 四态矩阵实跑 |
| `scripts/run_mutants.py` | 11902 | 八个变异体实跑 |
| `verification-artifacts/matrix.json` | 3245 | 四态矩阵结论（机器可读） |

## 三、未列入上表的部分

- `03_reference/src/**` 51 个源文件、`03_reference/tests/**` 4 个用例文件、`02_input/params/*` 5 份素材、`05_license/licenses/*` 50 份原文、`03_reference/node_modules/**` 52 个包：都在树里，逐件指纹见 `evidence/sha256sums.txt`。
- 文件总数（不含 node_modules / dist / test-results）：179。

