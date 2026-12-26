# alt1 契约摘要(18 条用例 → 可验证契约)

代号: F/Q/V=tests/{functional,quantitative,visual}.spec.ts, H=helpers.ts, PC=playwright.config.ts, VC=vite.config.ts, B=baseline/circuit_baseline.json, S=docs/施工单_alt1_梁文砚_20261226.md, R=04_rubric/rubric.md, CS/SW/ST/SJ=params/{cases,sweep,stimulus}.csv+solver.json; `F162`=该文件第 162 行. 18 条=F1-F10+Q1-Q4+V1/V3/V4/V5(V2/V6 目检).

## 0 挂载与运行

| 项 | 契约(源) |
|---|---|
| 落点/口径 | `03_reference/alt1/index.html`+同级 js/css; 纯静态零依赖零构建; **禁引用/复制 `03_reference/src`**; 口径=稀疏三元组 MNA+主元 LU+整步计数器+CSV 采样+SVG 折线(成品是 Canvas) (S9) |
| URL/跑法 | baseURL `http://127.0.0.1:4173/alt1/`, `goto('index.html')`→`/alt1/index.html` (PC36-40,H77); `vite build`→`cp -r alt1 dist/alt1`→`vite preview --port 4173 --strictPort --host 127.0.0.1`→`npx playwright test --project=alt1` (S15-21,PC28); 禁 `npx tsc`, 用 `./node_modules/.bin/vite` (S36); python 加 `PYTHONDONTWRITEBYTECODE=1` (S37) |
| 素材 | 绝对路径 `/cases.csv /sweep.csv /stimulus.csv /solver.json` (publicDir=`../02_input/params`); 相对路径 404→requestfailed→红 (S23,VC5-6,H76) |
| 视口/就绪 | 1440×900 默认; 1280×800(V1/V3/V4); 768×1024(V5) (PC21,V10/53/118/154); `__sim.ready===true` 于 4 素材+首帧后置位, 150 ms 内读数/标记入 DOM (H78-80) |
| 全局 | headless/workers=1/retries=0/timeout 120 s/expect 8 s; console.error、pageerror、requestfailed 任一非空即红 (PC12-25,H72-76,163) |

## 1 DOM 契约表

| 选择器/属性(源) | 必须成立 |
|---|---|
| `#panel`/`#stage` (V21-22,34-35,179,F446) | 左面板 1280 w=320、768 w=768 且 bottom≤`#stage`.top+0.5、h>200; `#stage`.left≥`#panel`.right |
| `#wave-wrap` (V23,38,189) | 1280 精确 960×540; 768 w≤768、right≤768.5 |
| `#wave-wrap svg` (H203,269,299) | 有 SVG 子节点; `#wave`/`#kcl` **不得是 canvas** |
| `[data-role=wave-walked]`/`[data-role=wave-future]` (H304-305,313-314,V96,99) | walked `stroke-width` parseFloat∈[1.5,3.5](写 `"2"`); future `stroke-dasharray` 非空 |
| `[data-role=wave-threshold]`/`[data-role=grid]` (H315-316,V101-102) | 在 `#wave-wrap` 内, 数量>0(12×6 网格) |
| `#tau-marker`/`.marker-dot`/`#tau-marker-text` (V104,108,111,H198-201) | 无 `hidden`; dot 真实盒 rect 短边 5-7 px; 文本含 `τ = 1.000 ms`、`v = 3.160 V` |
| `[data-role=kcl-ref]`/`[data-role=kcl-curve]`/`#kcl-ref-label` (H306-307,318-319,V141-145) | 在 `#kcl-wrap` 内; curve `points` 空白切分=100 点; label 含 `10⁻⁹`、`A` |
| `#row-r/#row-c/#row-l/#row-v` (V24,42-46,182) | 1280 纵向间距 12±1.5 px; 768 R/C、L/V 同行(top 差<1.5)、二行 top>一行 bottom−1、`row-r`.left<`row-c`.left−50 |
| `#sl-r/#sl-c/#sl-l/#sl-v` (F14-19,33,42) | `input[range]`; 赋 `.value`+dispatch `input` **同步**重算 |
| `#btn-play` `#btn-pause` `#btn-reset` `#btn-step`、`#btn-export-table/-samples/-stimulus`、`#sel-method`、`#sel-src`、`#preset-rl`(另 rc/rlc) (F97-117,196,235,238,300,329,334,389) | 均存在可 click, 导出按钮触发 download; select value `trapezoidal`\|`be`、`step`\|`pulse`\|`pl` |
| `#read-tau/#read-vss/#read-thr/#read-i0` (F10-46,162-163,261-278,382-444) | `1.000 ms`(另 `1.500 ms`/`0.750 ms`/`0.400 ms`/`0.900 ms`; L>0 含 `无闭式`)/`5.000 V`(另 `8.000 V`、`4.000 V`)/`3.160 V`/`5.000 mA` |
| `#read-kcl/#read-steps/#read-mp/#read-tp/#read-fps` (F95-99,165,402-403,H57) | `/e-\d+ A$/`(如 `6.732e-16 A`)/`0 / 2400`、`24 / 2400`/`—`(U+2014)/`—`/存在即可 |
| `#errtable-body` (F314-326,Q80-81) | tbody, 恒 12 `tr`、每行 6 `td`(电阻/电容/电感/闭式/拟合/相对误差, 第 6 列带 `%`); 初始 `tr.err` 0 行 |
| `#errtable-fail`/`#compare-body`/`#hint` (Q79,F356,F291,423) | 含 `0 / 12`/RC 态 3 个 `tr`/初始长度>5 |

## 2 交互契约(动作 → 必须出现)

| 动作(源) | 必须出现 |
|---|---|
| 初始 (F10-11,160-165,402-411,Q79) | 读数取 §1 初值; tr=12、tr.err=0、fail `0 / 12`; 未推进时 `#wave-wrap` w>100、刻度 13+7=20(不白屏) |
| `#sl-r`=1500 +input (F14-29) | 同步<100 ms; `state{r:1500,c:1,l:0,v:5}`; tau `1.500 ms`; c/l/v 不变 |
| `#sl-c`=0.5 (F32-47) | r 仍 1500; tau `0.750 ms`; `#sl-v`=8→vss `8.000 V`、tau 不变 |
| `#btn-step`×1/×60 (F97,V58,85) | `24 / 2400`(80 ms 内)/累计 1440 步、`samples[99].t`>0.0034 |
| `#btn-play`→`#btn-pause`/`#btn-reset` (F101-122) | `playedIndex`>24(8 s 内)、暂停 300 ms 不变/steps 回 `0 / 2400`、参数保留(r 仍 1200) |
| `#sel-method`=`be` (F196-205) | `state.method==='be'`; 100 点; 异于梯形法; v 单调不降(1e-12) |
| `#sel-src`=`pulse`/`pl` (F234-250) | 末点 v<1.0(step 末点>4.5)/`srcType==='pl'`、100 点、末点<step |
| `#preset-rl` (F389-393) | `compareRows()[0].name` 含 `L/R`, `.num` 含 `无` |
| `setState({l_mh:100})` (F373-386) | `snap.topology==='rlc_step'`; `#read-tau` 含 `无闭式`; `formulaHtml()` 含 `ζ`、`Mp`; `compareRows()` 有行 name 含 `超调量`; num 无 NaN/undefined/Infinity |
| `setState({r_ohm:0})` (F414-423) | false; `notices.length===1` 含 `时间常数无定义`+`未改动`; 回滚 r=1000; `#hint` 含 `时间常数无定义` |
| `setState({c_uf:0,l_mh:0})`/`{vsrc_v:-1}` (F426-439) | false; `notices[0]` 含 `C 必须大于 0`/`源电压必须大于 0` |
| 恢复 (F442-450) | 拒绝后 `setState({r:900,c:1,l:0,v:5})`→true; tau `0.900 ms`; `#panel` h>200、tr 12 |
| URL 读/写/新页 (F256-291) | `?r=1500&c=0.5&l=0&v=4&scale=2` 回填→tau `0.750 ms`、vss `4.000 V`; setState 后 100 ms 内地址含 `r=800`、`c=0.5`、`scale=2`; 新页同 state、tau `0.400 ms` |
| 非法 URL (F284-291) | `?r=abc&c=99&scale=7`→r1000,c1,scale1、`notices.length≥3` 拼串含 `不是数字`、`#hint` len>5、零报错 |

## 3 数值契约

| 项(源) | 契约 |
|---|---|
| 网格/样本 (F64-77,Q116) | `solver.dt_s===2.5e-6`; 2400 步=6 ms; 每 24 步采样、恒 100 点; `samples[i].t=(i+1)·60 µs`、末点 6 ms; `samples[step/24−1]`↔第 step 步; 样本 `{t,v:[v0=0,…vN],iR,iC,iL}`; 四档 scale 的 `JSON.stringify(samples)` 逐字节相等 |
| 节点/拓扑 (Q119-121,F381,Q99) | `v[0]`=地、`v[1]`=源(`v_fine[0]`=Vss)、`v[2]`=RC 结; `snap.probe`=探针下标(默认 RC=2); `L>0&&C>0→rlc_step`、`L>0&&C==0→rl_start`、`L==0→rc_charge` |
| 缩放 (F57-88) | 每帧 `8·scale` 步(SJ `step_cap_per_frame=8`), dt 不变; 总步恒 2400; `runLive(scale,method)→{frames,steps,samples}`; `f(1×)/f(2×)∈(1.8,2.2)`、`f(.25×)/f(1×)>3.5` |
| 阈值/τ (F162,V88,91,F154-157) | `V_thr=0.632·Vss`(SJ `tau_threshold_ratio`), 默认 3.160 V; v_probe 跨 0.632·Vss 相邻样本点线性插值; `snap.tau={fit:{found,tau,threshold,truth},relErrFit,truth:R·C,nearest}`; relErrFit≤1e-3; `nearest`≈0.0031 须>0.00101 |
| 精度/relErr (F144-151,Q33-35,134) | `precision()` 12 行 `{case_id,topology,n:100,maxRel,maxRes}`, maxRel≤1e-4 且严格 <、maxRes≤1e-9; `relErr=|a−b|/max(|b|,1e-6·vref)`, 电压 vref=vsrc_v, 电流 vref=`max(|vsrc|,1e-3)/1000` 且比绝对值 |
| Q2 复算 (Q93-141) | 遍历 B.cases: `setState({r,l,c(仅 rl_start 置 0),v,srcType,method:'trapezoidal',scale:1})`→`runLive(1,'trapezoidal')`; 拓扑一致; 5 probe(step 24/48/96/120/240) 逐点 `v[n+1]`vs`v_fine[n]`、`iR/iC/iL`vs`cur_fine.R/C/L` ≤5e-3 且最坏严格 < |
| 阶次 (F174-192,Q178-192) | `snap.maxRes≤1e-9`; `ladder().trap` 4 档 h=dt,dt/2,dt/4,dt/8, `order=log2(e[i−1]/e[i])` 首档 NaN; trap 3 个 order∈(1.8,2.2)、误差单调降、比值 3.5-4.5; `be` ≥4 档 3 个 order∈(0.8,1.2); 末档 `trap.err<be.err/5` |
| ladder 口径 (Q194-198,B.kcl) | `e=|v_num−v_exact|/max(|v_exact|,1e-6·Vss)`、`v_exact=Vss(1−e^(−t/τ))`, **固定 60 µs 网格** t=k·60 µs(k=1..100) 取最大; dt 档 5.0536e-7 vs B 5.05365e-7 差<0.01%(按自身 24 步取样则偏 1.5-2.7%) |
| 性能/读数 (Q206-228,F160-165) | `perf()→{fpsMedian,fpsSamples,singleStepMs,fullRunMs}`; ≥55、≥20、≤0.08(一个 dt 步)、≤200(2400 步); 读数 `toFixed(3)+" "+单位` |
| 几何 (V61-92,123-138) | `waveGeo()→{xTicksMs[13](0..6 步 .5),yTicksV[7](0..6 步 1),xMaxMs:6,box}`; `kclGeo()→{logMin:−18,logMax:−8,tickLogs:11,pointCount:100,refValue:1e-9,maxResidual∈[0,1e-9),box,refPctTop=((box.bottom−y(1e-9))/height)·100}` 自洽 ±2% |
| `__sim` (H5-49) | 必备 `ready,state,snap,table,notices,playedIndex,solver,stimulus.frames,setState,runLive,ladder,perf,roundTrip,compareRows,formulaHtml,stimulusWithSeed,stimulusCsv,sampleCsv,precision,waveGeo,kclGeo`; H 另用 play/pause/stepOnce/reset/applyPreset/samples/series/live/median/tableNoteHtml/sampleRows/errorCsv/cases/sweep; `solver.{tau_fit_tol,kcl_tol,tol_vs_analytic,seed,fps_floor}`===SJ(1e-3/1e-9/1e-4/20261224/55) (Q42,166,206) |

**B 五组(施工单称 26 项对照; 条目 12/12/11/10/16)**

- `cases`(12): case_id,topology,src_type,r_ohm,l_mh,c_uf,vsrc_v,n_samples,tau_s,zeta,mp,tp_s,i0_a,max_rel_err_v,kcl_max_a,probes[5]{step,t_s,v_coarse,v_fine,cur_coarse,cur_fine{R,C,L}},tau_fit_s,tau_fit_rel_err,tau_nearest_s,tau_nearest_rel_err,steps_per_tau. 取值: C-REF τ=1 ms、i0=5 mA、max_rel_err_v 5.05e-7; C-08 ζ.63246/Mp.076911/tp 1.2825 ms; C-10 ζ.31623/Mp.3509/tp .5236 ms; C-06/C-10/C-11 多键 null; kcl 全≤6.7e-15
- `sweep`(12): row,r_ohm,c_uf,vsrc_v,tau_closed_s,tau_fit_s,rel_err,tau_nearest_s,rel_err_nearest,steps_per_tau. R=150..1800 步 150、c1、v5; τ 0.15-1.8 ms; rel_err 最坏 3.4795e-4
- `rlc`: case_id(C-08),r_ohm,l_mh,c_uf,vsrc_v,zeta,mp_closed,tp_closed_s,mp_numeric,tp_numeric_s,mp_rel_err(.0769115/.00128255/5.115e-4)
- `kcl`: case_id,kcl_max_a,max_rel_err_v_dt,h_ladder_s[4],err_ladder[4]=[5.05365e-7,1.26341e-7,3.15853e-8,7.89630e-9],ratios[3],orders[3],be_h_s,be_err=[1.21090e-3,6.15165e-4],be_order=.977
- `meta`: generator,method,dt_s,oracle_h_s,dt_oracle_ratio,integrator,node_method,sample_stride_steps,samples_per_run,tau_threshold_ratio,thresholds{kcl_tol,tol_vs_analytic,tol_vs_oracle,tau_fit_tol,order_expected,fps_floor,step_ms_ceiling},input_sha256,dirty_case_ids=[C-04,C-07,C-09,C-11,C-12],cleaned_rows,sweep_rows,stimulus_frames

## 4 导出/下载契约

| 项(源) | 契约 |
|---|---|
| 误差表 (F300-311) | 点击即 `download`; `suggestedFilename()` 含 `error`; UTF-8 无 BOM(首字节≠0xEF); 仅 LF; 表头+12=13 行, 行尾恰一个 `\n` |
| 列头 (F310-311) | 逐字 `电阻(Ω),电容(µF),电感(mH),闭式时间常数(ms),拟合时间常数(ms),相对误差`; 每行 6 列 |
| 咬合 (F314-326) | 前 5 列 CSV 单元格**逐字等于** `#errtable-body tr td` trim 文本; 第 6 列=页面文本去 `%`(共用 formatter, td 不带单位/空格) |
| 采样/激励 (F329-337) | 表头 `t_s,v_probe_v,v_exact_v,i_r_a,i_c_a,i_l_a,kcl_res_a`/`frame,t_ms,v_in_V`; 各 101 行 |
| 读回 (F340-345,222-230) | `roundTrip()→samples{ok:true,n:100,matched:100}`、`stimulus{ok:true,matched:100}`(toPrecision(12) 或原值); `stimulusCsv()` 两次逐字相等 |

## 5 视觉目检项 V1-V6

| 项(源) | 要求 |
|---|---|
| V1 (V31-46)+**横向滚动坑** (PC20-21,V31,178) | scrollWidth≤clientWidth; `#panel` w=320±1 且 right≤`#stage`.left+0.5; `#wave-wrap` 960×540; 滑块间距 12±1.5. 坑: 320+960=1280 零余量, body margin 0、border-box、panel/stage 无 gap/padding/border; **1280×800 不得出纵向滚动条**(竖条吃 ~15 px→clientWidth 1265<1280 即溢出), 整页压进 800 高 |
| V2 目检 (R14) | 横轴 0-6 ms、纵轴 0-6 V、12×6 格(0.5 ms×1 V)、原点左下、零电平线标注; 对照 `evidence/screenshots/1280x800_full.png`、`01_仿真台.svg` |
| V3 (V79-111) | 60 步后: 刻度 13/7; threshold∈(3.1595,3.161); tau∈(.99,1.01) ms; `#tau-marker` 未 hidden; 圆点 5-7 px; 文本见 §1 |
| V4 (V125-147) | 见 §3 几何; curve `points` 恰 100 点; kcl-ref 在; label 含 `10⁻⁹`+`A`; refPctTop ±2% |
| V5 (V175-190) | 768×1024: 无横向溢出; panel bottom≤stage top+0.5、w=768; R/C、L/V 同行; `#wave-wrap` w≤768、right≤768.5(断点改两列栅格+流式宽度) |
| V6 目检 (R18) | 表头三行说明齐(步长 2.5 µs/积分方法 梯形法/τ 阈值 0.1%)、超阈行标红(`tr.err`)、表末失败计数 0; 对照 `02_波形与误差表.svg` |

## 6 18 条用例逐条清单

| 用例(源行) | 断言要点 | 失败高发点 |
|---|---|---|
| F1 滑块重算 (F8-50) | input 同步<100ms; 只动目标参数 | 表未缓存超时 |
| F2 缩放 (F52-91) | 四档 JSON 等; 帧数反比; 步数恒 2400 | samples 非确定字段 |
| F3 播放单步 (F93-125) | 24 步/次; 暂停冻结; reset 保参数 | 单步非 24；pause 后 rAF 仍走 |
| F4 τ 与节点电压 (F127-168) | maxRel<1e-4 严格; fit≤1e-3; nearest | 拿最近步点当 τ |
| F5 积分方法 (F170-208) | trap≈2 阶、be≈1 阶; trap 末档<be/5 | 首档 order 非 NaN |
| F6 激励与种子 (F210-253) | seed 20261224; 换种子异; frames 100 | pl 未读 stimulus.csv |
| F7 地址栏五参数 (F255-295) | 五参数回填; 写回; 新页同; 非法≥3 提示 | 不写回地址; scale 未回填 |
| F8 导出 CSV (F297-348) | 无 BOM/CR; 13 行 6 列; 与 DOM 逐字同 | BOM/CRLF; 两处格式不一 |
| F9 闭式对照 (F350-396) | 3 行; rel 以 `%` 结尾; τ = R·C | 公式用 ASCII `-` |
| F10 非法输入与空态 (F398-452) | 空态 `—`+20 刻度; 三种拒绝+文案 | 占位非 `—`; 缺 `未改动` |
| Q1 误差表 (Q38-85) | 序同 SW; relErr≤1e-3; fail `0 / 12` | 行序错; tauFit 差>1e-3 |
| Q2 oracle 复算 (Q87-151) | 12 工况逐点≤5e-3; 100 点 | rl_start 未置 c=0; 索引差 1 |
| Q3 KCL 收敛 (Q153-201) | maxRes≤1e-9; orders≈2.0; 与 err_ladder 差<5% | ladder 口径错; log10 |
| Q4 性能 (Q203-230) | fps≥55、帧≥20、单步≤0.08、全程≤200 | 每帧全量重算; 帧样本<20 |
| V1 布局 (V12-53) | 无横向滚动; panel 320; 960×540 | 320+960 无余量 |
| V3 波形与 τ (V55-118) | 见 §1 wave-*/tau-marker 行 | 圆点非 DOM; width 带 `px` |
| V4 KCL 曲线 (V120-154) | 见 §3 几何 + §1 kcl-* 行 | points<100; 残差 0 |
| V5 768 排布 (V156-192) | 面板上堆、滑块两列、无溢出 | 画布固定 960 溢出 |

## 7 坑与禁用清单

1. **不得用 canvas**: `#wave`/`#kcl` 若带 `getContext` 会走像素计色分支必红; SVG 放 `#wave-wrap svg`, kcl-ref 在 `#kcl-wrap` 内 (H203,269,299-321).
2. 不共享/不复制 `03_reference/src`; 零依赖零构建; 控制台零 error(不 404, favicon 用 data:) (S9,H72-76).
3. 阈值须 `0.632·Vss`: `1−1/e` 得 3.1606→`3.161`, `#read-thr` 与 marker 文本即失配 (F162,V110).
4. 1280 下 960×540 精确(border-box 含边框); 竖条陷阱见 §5; 播放帧内只推积分+重画, 不重算 12 行表.
5. C-06(rl_start): B 里 C=1.0 不进网表, 复算前置 `c_uf=0` (Q96-100); `v[0]`=地、`v[1]`=源; Q3 与 B 的 5% 咬合靠 60 µs 固定网格取最大相对误差(§3).
6. 误差表用 **sweep.csv**(R150..1800 步 150/c1/v5), 工况复算用 **cases.csv**; cases 清洗: `1.5 kΩ`→1500、`470 nF`→0.47、`2e-1`→0.2、L 空→0、V 空→5.0、`pl` 取 ST.
7. 素材一律绝对路径 fetch (H76,S23); 字段名逐字照 §1-§3, `snap.tau.fit.threshold`=3.160 V; 只跑 `npx playwright test --project=alt1`(outputDir `./test-results/alt1`), 只写 `03_reference/alt1/`, `evidence/alt1_vs_ref.json`+matrix/RUN_LOG 归后续任务 (S25-30).
