# 一票否决项（六条）

任意一条触发即判整题不达标，不做部分给分。每条给出落点、被杀断言与留证文件。

| 编号 | 一票否决项 | 落点（可复现的错法） | 被杀断言 | 留证 |
|---|---|---|---|---|
| B1 | τ 不插值而直接取最近步点 | 03_reference/src/sample/taufit.ts::fitTau 里把 interpolateCrossing 换成 nearestStepTau | F4（nearest > 0.00101）、Q1（12 行 rel_err 整列超 1×10⁻³） | `evidence/mutant_M2.txt` |
| B2 | 时间缩放改动 dt（把 dt 乘缩放系数） | 03_reference/src/integrate/accumulator.ts 里对 dt 乘 scale | F2（1× 与 2× 采样序列不再逐点一致） | `evidence/mutant_M5.txt` |
| B3 | 步长不是 2.5 微秒，或梯形法退成后向欧拉导致误差与阶数超阈 | 03_reference/src/integrate/trap.ts 的梯形权重退成 be 权重；dt 改值 | Q3（观测阶落到 1.0）、F4（相对误差超 1×10⁻⁴） | `evidence/mutant_M1.txt` |
| B4 | 激励使用未固定的随机源（丢掉 xorshift32 固定种子） | 03_reference/src/sample/generator.ts 里把 xorshift32 结果换成 Math.random() | F6（同种子两次激励序列不一致） | `evidence/mutant_M6.txt` |
| B5 | 误差表用硬编码常量冒充现算（或 τ 公式写错导致整列超阈） | 03_reference/src/model/analytic.ts 的 τ 公式写成 2·R·C；直接写死误差列常量同理 | Q1（误差列整列超阈）、F9（闭式值列与公式文本不一致） | `evidence/mutant_M7.txt` |
| B6 | 控制台报错或页面白屏 | 任意运行期异常（tests/helpers.ts::expectNoConsoleErrors 对 console.error/pageerror/requestfailed 全收） | F1–F10 末尾 expectNoConsoleErrors 断言失败；V1 画布像素统计为 0 | `evidence/run.log（空态与非法输入段）` |

六条与 `04_rubric/rubric.json` 的对应：B1↔F4/Q1，B2↔F2，B3↔Q3/F4，B4↔F6，B5↔Q1/F9，B6↔F1–F10 末尾的控制台断言与 V1 画布像素统计。
