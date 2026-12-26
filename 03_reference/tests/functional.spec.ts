// 功能类 rubric 的可自动化断言：F1–F10。
// 两套实现共用同一套元素 id 与 window.__sim 契约；判据落在行为与读数上。
import * as fs from 'fs';
import { test, expect, type Page } from '@playwright/test';
import { expectNoConsoleErrors, open } from './helpers';

test.describe('功能 F', () => {
  test('F1 四个滑块即时重算：单次重算 ≤100 ms，改 R 只动 τ、不串改其他参数', async ({ page }) => {
    const errs = await open(page);
    expect(await page.textContent('#read-tau')).toContain('1.000 ms');

    // 直接在页面里派发 input 事件，量同步重算耗时（含拟合 + 12 行误差表缓存命中）
    const ms = await page.evaluate(() => {
      const el = document.getElementById('sl-r') as HTMLInputElement;
      const t0 = performance.now();
      el.value = '1500';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return performance.now() - t0;
    });
    expect(ms, `单次重算 ${ms.toFixed(1)} ms，超过 100 ms 上限`).toBeLessThan(100);

    const st = await page.evaluate(() => window.__sim.state);
    expect(st.r_ohm).toBe(1500);
    // 只动了 R：其余三个参数原样
    expect(st.c_uf).toBe(1);
    expect(st.l_mh).toBe(0);
    expect(st.vsrc_v).toBe(5);
    // τ = R·C = 1.5 ms
    expect(((await page.textContent('#read-tau')) ?? '').trim()).toBe('1.500 ms');

    // 再动 C：τ = R·C = 1.5 × 0.5 = 0.750 ms，且 R 保持 1500
    await page.evaluate(() => {
      const el = document.getElementById('sl-c') as HTMLInputElement;
      el.value = '0.5';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(await page.evaluate(() => window.__sim.state.r_ohm)).toBe(1500);
    expect(((await page.textContent('#read-tau')) ?? '').trim()).toBe('0.750 ms');

    // 动 V：稳态值跟着变，τ 不变
    await page.evaluate(() => {
      const el = document.getElementById('sl-v') as HTMLInputElement;
      el.value = '8';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(((await page.textContent('#read-vss')) ?? '').trim()).toBe('8.000 V');
    expect(((await page.textContent('#read-tau')) ?? '').trim()).toBe('0.750 ms');

    expectNoConsoleErrors(errs);
  });

  test('F2 时间缩放只改每帧步数、绝不改 dt：四档缩放逐点一致，帧数成反比', async ({ page }) => {
    const errs = await open(page);

    const r = await page.evaluate(() => {
      const sim = window.__sim;
      const runs = [0.25, 0.5, 1, 2].map((s) => sim.runLive(s, 'trapezoidal'));
      return {
        dt: sim.solver.dt_s,
        runs: runs.map((x) => ({ frames: x.frames, steps: x.steps, samples: x.samples })),
      };
    });

    expect(r.dt).toBe(2.5e-6);
    const base = r.runs[2].samples;
    expect(base.length).toBe(100);

    // 采样间距恒为 24·dt = 60 µs
    for (let i = 1; i < base.length; i++) {
      expect(base[i].t - base[i - 1].t).toBeCloseTo(24 * r.dt, 12);
    }

    // 四档缩放的采样序列逐点一致（步数、时间、节点电压、支路电流、残差全部相等）
    for (const k of [0, 1, 3]) {
      const s = r.runs[k].samples;
      expect(s.length, `${[0.25, 0.5, 1, 2][k]}× 档采样点数不同`).toBe(base.length);
      expect(JSON.stringify(s)).toBe(JSON.stringify(base));
    }

    // 每帧步数随缩放变化：2× 的帧数约为 1× 的一半，0.25× 约为 4 倍
    const f = r.runs.map((x) => x.frames);
    expect(f[3]).toBeLessThan(f[2]);
    expect(f[2] / f[3]).toBeGreaterThan(1.8);
    expect(f[2] / f[3]).toBeLessThan(2.2);
    expect(f[0] / f[2]).toBeGreaterThan(3.5);
    // 总步数不随缩放变化
    expect(new Set(r.runs.map((x) => x.steps)).size).toBe(1);
    expect(r.runs[0].steps).toBe(2400);

    expectNoConsoleErrors(errs);
  });

  test('F3 播放/暂停/重置/单步：单步推进 24 步，暂停后步数冻结，重置回 0 且参数不变', async ({ page }) => {
    const errs = await open(page);
    expect(((await page.textContent('#read-steps')) ?? '').trim()).toBe('0 / 2400');

    await page.click('#btn-step');
    await page.waitForTimeout(80);
    expect(((await page.textContent('#read-steps')) ?? '').trim()).toBe('24 / 2400');

    await page.click('#btn-play');
    // 每帧最多 8 步、每 24 步一个采样点，无头 Chromium 下 rAF 帧率不稳（曾观测到 ≈45 fps），
    // 所以不固定等 400 ms，而是轮询到推进超过 24 个采样点为止。
    await expect
      .poll(() => page.evaluate(() => window.__sim.playedIndex), { timeout: 8000, intervals: [100, 200, 300] })
      .toBeGreaterThan(24);
    await page.click('#btn-pause');
    await page.waitForTimeout(150);
    const s1 = await page.evaluate(() => window.__sim.playedIndex);
    expect(s1, '播放期间没有推进').toBeGreaterThan(24);
    await page.waitForTimeout(300);
    const s2 = await page.evaluate(() => window.__sim.playedIndex);
    expect(s2, '暂停后步数仍在增长').toBe(s1);

    // 重置：步数回 0，参数原封不动
    await page.evaluate(() => window.__sim.setState({ r_ohm: 1200 }));
    await page.click('#btn-reset');
    await page.waitForTimeout(120);
    expect(((await page.textContent('#read-steps')) ?? '').trim()).toBe('0 / 2400');
    const st = await page.evaluate(() => window.__sim.state);
    expect(st.r_ohm, '重置把用户参数也重置了').toBe(1200);
    expect(st.c_uf).toBe(1);

    expectNoConsoleErrors(errs);
  });

  test('F4 τ 拟合与节点电压：12 个工况对闭式解误差 ≤1e-4，τ 拟合相对误差 ≤1e-3，读数与内部值一致', async ({ page }) => {
    const errs = await open(page);

    const p = await page.evaluate(() => {
      const sim = window.__sim;
      return {
        prec: sim.precision(),
        tol: sim.solver.tol_vs_analytic,
        kclTol: sim.solver.kcl_tol,
        tauTol: sim.solver.tau_fit_tol,
        fit: sim.snap.tau.fit,
        relErrFit: sim.snap.tau.relErrFit,
        truth: sim.snap.tau.truth,
        nearest: sim.snap.tau.nearest,
      };
    });

    expect(p.prec.length).toBe(12);
    for (const row of p.prec) {
      expect(row.maxRel, `${row.case_id} 越界：maxRel=${row.maxRel}`).toBeLessThanOrEqual(p.tol);
      expect(row.maxRes, `${row.case_id} KCL 残差越界：${row.maxRes}`).toBeLessThanOrEqual(p.kclTol);
      expect(row.n, `${row.case_id} 采样点数不是 100`).toBe(100);
    }
    // 最坏工况也留有余量（不是贴线通过）
    expect(Math.max(...p.prec.map((r) => r.maxRel))).toBeLessThan(p.tol);

    // τ 取插值拟合结果：相对误差 ≤1e-3，且不等于最近步点的量化值
    expect(p.fit.found).toBe(true);
    expect(Math.abs(p.fit.tau - p.truth) / p.truth).toBeLessThanOrEqual(p.tauTol);
    expect(p.relErrFit).toBeLessThanOrEqual(p.tauTol);
    expect(p.nearest).toBeGreaterThan(0.00101); // 最近步点落在 1.020 ms，未插值必超差

    // 界面读数 = 内部值（toPrecision(3)）
    expect(((await page.textContent('#read-tau')) ?? '').trim()).toBe('1.000 ms');
    expect(((await page.textContent('#read-vss')) ?? '').trim()).toBe('5.000 V');
    expect(((await page.textContent('#read-thr')) ?? '').trim()).toBe('3.160 V');
    expect(((await page.textContent('#read-i0')) ?? '').trim()).toBe('5.000 mA');
    const kclTxt = ((await page.textContent('#read-kcl')) ?? '').trim();
    expect(kclTxt).toMatch(/e-\d+ A$/);

    expectNoConsoleErrors(errs);
  });

  test('F5 积分方法开关：梯形法观测阶 2.0±0.2、后向欧拉 1.0±0.2，切换后波形随之改变', async ({ page }) => {
    const errs = await open(page);

    const lad = await page.evaluate(() => window.__sim.ladder());
    expect(lad.trap.length).toBe(4);
    // ladder 的首档 order 为 NaN（没有上一档可比值），其余档给 log2(prev/err)
    const trapOrders = lad.trap.map((x) => x.order).filter((o) => Number.isFinite(o));
    expect(trapOrders.length).toBe(3);
    for (const o of trapOrders) {
      expect(o, `梯形法观测阶 ${o} 不在 2.0±0.2`).toBeGreaterThan(1.8);
      expect(o - 2).toBeLessThan(0.2);
    }
    const beOrders = lad.be.map((x) => x.order).filter((o) => Number.isFinite(o));
    expect(beOrders.length).toBe(3);
    for (const o of beOrders) {
      expect(o, `后向欧拉观测阶 ${o} 不在 1.0±0.2`).toBeGreaterThan(0.8);
      expect(o - 1).toBeLessThan(0.2);
    }
    // 细步长下梯形法误差明显小于后向欧拉（差 2 个量级）
    // 两法都按相对误差比（err 字段已是相对值）
    const trapErr = lad.trap[lad.trap.length - 1].err;
    const beErr = lad.be[lad.be.length - 1].err;
    expect(trapErr).toBeLessThan(beErr / 5);

    // 界面上切方法：快照变化，采样仍 100 点，且无振荡（单调不降）
    const before = await page.evaluate(() => JSON.stringify(window.__sim.snap.samples.map((s: { v: number[] }) => s.v[window.__sim.snap.probe])));
    await page.selectOption('#sel-method', 'be');
    await page.waitForTimeout(150);
    const af = await page.evaluate(() => ({
      method: window.__sim.state.method,
      v: window.__sim.snap.samples.map((s: { v: number[] }) => s.v[window.__sim.snap.probe]),
    }));
    expect(af.method).toBe('be');
    expect(af.v.length).toBe(100);
    expect(JSON.stringify(af.v)).not.toBe(before);
    for (let i = 1; i < af.v.length; i++) expect(af.v[i]).toBeGreaterThanOrEqual(af.v[i - 1] - 1e-12);

    expectNoConsoleErrors(errs);
  });

  test('F6 激励源与固定种子：三种激励可切换、同种子逐点相同、换种子不同、激励可导出读回', async ({ page }) => {
    const errs = await open(page);

    const seed = await page.evaluate(() => window.__sim.solver.seed);
    expect(seed).toBe(20261224);

    const s = await page.evaluate(() => {
      const sim = window.__sim;
      return {
        a: sim.stimulusWithSeed(20261224),
        b: sim.stimulusWithSeed(20261224),
        c: sim.stimulusWithSeed(4321),
        csvA: sim.stimulusCsv(),
        csvB: sim.stimulusCsv(),
        frames: sim.stimulus.frames.length,
      };
    });
    expect(s.a.length).toBe(100);
    expect(JSON.stringify(s.a), '同一种子两次生成的激励不一致').toBe(JSON.stringify(s.b));
    expect(JSON.stringify(s.a), '换种子后激励竟然相同（种子没生效）').not.toBe(JSON.stringify(s.c));
    expect(s.csvA).toBe(s.csvB);
    expect(s.frames).toBe(100);

    // 三种激励都能切，且波形确实不同：step 末点≈V_ss，pulse(3 ms) 末点已跌回 0，pl 来自 stimulus.csv
    const lastStep = await page.evaluate(() => window.__sim.snap.samples[99].v[window.__sim.snap.probe]);
    await page.selectOption('#sel-src', 'pulse');
    await page.waitForTimeout(150);
    const lastPulse = await page.evaluate(() => window.__sim.snap.samples[99].v[window.__sim.snap.probe]);
    await page.selectOption('#sel-src', 'pl');
    await page.waitForTimeout(150);
    const lastPl = await page.evaluate(() => ({
      srcType: window.__sim.state.srcType,
      v: window.__sim.snap.samples[99].v[window.__sim.snap.probe],
      n: window.__sim.snap.samples.length,
    }));

    expect(lastStep).toBeGreaterThan(4.5);
    expect(lastPulse, 'pulse（3 ms）在 6 ms 处应已跌回 0 附近').toBeLessThan(1.0);
    expect(lastPl.srcType).toBe('pl');
    expect(lastPl.n).toBe(100);
    expect(lastPl.v).toBeLessThan(lastStep);

    expectNoConsoleErrors(errs);
  });

  test('F7 地址栏五参数：可分享回填、改参数即写回地址栏、新开页画面一致、非法值回默认并提示', async ({ page }) => {
    const errs = await open(page, '?r=1500&c=0.5&l=0&v=4&scale=2');

    const st = await page.evaluate(() => window.__sim.state);
    expect(st).toMatchObject({ r_ohm: 1500, c_uf: 0.5, l_mh: 0, vsrc_v: 4, scale: 2 });
    expect(((await page.textContent('#read-tau')) ?? '').trim()).toBe('0.750 ms');
    expect(((await page.textContent('#read-vss')) ?? '').trim()).toBe('4.000 V');

    // 改参数后地址栏同步更新
    await page.evaluate(() => window.__sim.setState({ r_ohm: 800 }));
    await page.waitForTimeout(100);
    const url = page.url();
    expect(url).toContain('r=800');
    expect(url).toContain('c=0.5');
    expect(url).toContain('scale=2');

    // 复制链接新开页：五参数回填、读数一致
    const q = new URL(url).search;
    const page2 = await page.context().newPage();
    const errs2 = await open(page2, q);
    const st2 = await page2.evaluate(() => window.__sim.state);
    expect(st2).toMatchObject({ r_ohm: 800, c_uf: 0.5, l_mh: 0, vsrc_v: 4, scale: 2 });
    expect(((await page2.textContent('#read-tau')) ?? '').trim()).toBe('0.400 ms');
    expect(((await page2.textContent('#read-vss')) ?? '').trim()).toBe('4.000 V');
    await page2.close();
    expectNoConsoleErrors(errs2);

    // 非法值：回默认 + 出提示，不崩
    const bad = await page.context().newPage();
    const errs3 = await open(bad, '?r=abc&c=99&scale=7');
    const bst = await bad.evaluate(() => ({ state: window.__sim.state, notices: window.__sim.notices }));
    expect(bst.state.r_ohm).toBe(1000);
    expect(bst.state.c_uf).toBe(1);
    expect(bst.state.scale).toBe(1);
    expect(bst.notices.length).toBeGreaterThanOrEqual(3);
    expect(bst.notices.join(' ')).toContain('不是数字');
    expect(((await bad.textContent('#hint')) ?? '').length).toBeGreaterThan(5);
    await bad.close();
    expectNoConsoleErrors(errs3);
    expectNoConsoleErrors(errs);
  });

  test('F8 导出 CSV：误差表 6 列 12 行、LF 换行、无 BOM，行数与页面一致，导出后可读回校验', async ({ page }) => {
    const errs = await open(page);

    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-table')]);
    expect(dl.suggestedFilename()).toContain('error');
    const p1 = await dl.path();
    const buf = fs.readFileSync(p1!);
    // 无 BOM：首字节不是 UTF-8 BOM 的 0xEF（表头以「电」的三字节 0xE7 起头）
    expect(buf[0], '出现 UTF-8 BOM').not.toBe(0xef);
    const txt = buf.toString('utf8');
    expect(txt.includes('\r'), '出现 CR，应为 LF 换行').toBe(false);
    const lines = txt.replace(/\n$/, '').split('\n');
    expect(lines.length).toBe(1 + 12);
    expect(lines[0]).toBe('电阻(Ω),电容(µF),电感(mH),闭式时间常数(ms),拟合时间常数(ms),相对误差');
    for (const ln of lines.slice(1)) expect(ln.split(',').length).toBe(6);

    // 行数与页面表格一致，且数值一致
    const dom = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#errtable-body tr')).map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) => (td.textContent ?? '').trim()),
      ),
    );
    expect(dom.length).toBe(12);
    expect(lines.length - 1).toBe(dom.length);
    // 每行前五列（电阻/电容/电感/闭式/拟合）逐字相等；相对误差列页面带 % 号
    for (let i = 0; i < 12; i++) {
      const csvCells = lines[i + 1].split(',');
      for (let j = 0; j < 5; j++) expect(csvCells[j]).toBe(dom[i][j]);
      expect(csvCells[5].replace('%', '')).toBe(dom[i][5].replace('%', ''));
    }

    // 采样序列 / 激励序列也能导出并读回
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-samples')]);
    const s2 = fs.readFileSync((await dl2.path())!, 'utf8').replace(/\n$/, '').split('\n');
    expect(s2[0]).toBe('t_s,v_probe_v,v_exact_v,i_r_a,i_c_a,i_l_a,kcl_res_a');
    expect(s2.length).toBe(101);

    const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-stimulus')]);
    const s3 = fs.readFileSync((await dl3.path())!, 'utf8').replace(/\n$/, '').split('\n');
    expect(s3[0]).toBe('frame,t_ms,v_in_V');
    expect(s3.length).toBe(101);

    // 读回校验：导出的每个点读回后与内存序列逐点一致
    const rt = await page.evaluate(() => window.__sim.roundTrip());
    expect(rt.samples.ok, `采样序列读回 ${rt.samples.matched}/${rt.samples.n}`).toBe(true);
    expect(rt.samples.n).toBe(100);
    expect(rt.samples.matched).toBe(100);
    expect(rt.stimulus.ok).toBe(true);
    expect(rt.stimulus.matched).toBe(100);

    expectNoConsoleErrors(errs);
  });

  test('F9 闭式对照面板：RC 三行闭式/数值/相对误差，L>0 时改判二阶（ζ、Mp 公式 + 无闭式 τ）', async ({ page }) => {
    const errs = await open(page);

    const rc = await page.evaluate(() => ({
      rows: window.__sim.compareRows(),
      html: window.__sim.formulaHtml(),
      domRows: document.querySelectorAll('#compare-body tr').length,
    }));
    expect(rc.domRows).toBe(3);
    expect(rc.rows.length).toBe(3);
    expect(rc.rows.map((r) => r.name).join('|')).toContain('τ');
    expect(rc.rows[1].name).toContain('v(6 ms)');
    expect(rc.rows[2].name).toContain('v(0)');
    // 每行都有闭式值、数值、相对误差三格且不含 NaN/undefined
    for (const r of rc.rows) {
      expect(r.closed).not.toMatch(/NaN|undefined/);
      expect(r.num).not.toMatch(/NaN|undefined|e\+\d{2,}/);
      expect(r.rel).toMatch(/%$/);
    }
    expect(rc.html).toContain('τ = R·C');
    expect(rc.html).toContain('exp(−t/τ)');

    // L > 0 → 二阶，无闭式 τ，改给 ζ 与 Mp 公式
    await page.evaluate(() => window.__sim.setState({ l_mh: 100 }));
    await page.waitForTimeout(150);
    const rlc = await page.evaluate(() => ({
      rows: window.__sim.compareRows(),
      html: window.__sim.formulaHtml(),
      tau: (document.getElementById('read-tau')!.textContent ?? '').trim(),
      topo: window.__sim.snap.topology,
    }));
    expect(rlc.topo).toBe('rlc_step');
    expect(rlc.tau).toContain('无闭式');
    expect(rlc.html).toContain('ζ');
    expect(rlc.html).toContain('Mp');
    expect(rlc.rows.map((r) => r.name).join('|')).toContain('超调量');
    for (const r of rlc.rows) expect(r.num).not.toMatch(/NaN|undefined|Infinity/);

    // RL 预设：一阶但无 63.2% 拟合口径，τ 用 L/R
    await page.click('#preset-rl');
    await page.waitForTimeout(200);
    const rl = await page.evaluate(() => window.__sim.compareRows());
    expect(rl[0].name).toContain('L/R');
    expect(rl[0].num).toContain('无');

    expectNoConsoleErrors(errs);
  });

  test('F10 非法输入与空态：R=0 等组合整单拒绝、只提示不崩，画布不白屏', async ({ page }) => {
    const errs = await open(page);

    // 未推进时的空态：步数 0，二阶读数显示占位符，画布已有网格（不是白屏）
    expect(((await page.textContent('#read-steps')) ?? '').trim()).toBe('0 / 2400');
    expect(((await page.textContent('#read-mp')) ?? '').trim()).toBe('—');
    expect(((await page.textContent('#read-tp')) ?? '').trim()).toBe('—');
    const geo = await page.evaluate(() => {
      const g = window.__sim.waveGeo();
      const wrap = document.getElementById('wave-wrap')!.getBoundingClientRect();
      return { w: wrap.width, h: wrap.height, grid: g.xTicksMs.length + g.yTicksV.length };
    });
    expect(geo.w).toBeGreaterThan(100);
    expect(geo.grid).toBe(20);

    // R = 0：整单拒绝，参数回滚，提示写明原因
    const bad = await page.evaluate(() => {
      const ret = window.__sim.setState({ r_ohm: 0 });
      return { ret, notices: window.__sim.notices, state: window.__sim.state, hint: document.getElementById('hint')!.textContent ?? '' };
    });
    expect(bad.ret).toBe(false);
    expect(bad.notices.length).toBe(1);
    expect(bad.notices[0]).toContain('时间常数无定义');
    expect(bad.notices[0]).toContain('未改动');
    expect(bad.state.r_ohm).toBe(1000);
    expect(bad.hint).toContain('时间常数无定义');

    // L = 0 且 C = 0：同样的拒绝口径
    const bad2 = await page.evaluate(() => {
      const ret = window.__sim.setState({ c_uf: 0, l_mh: 0 });
      return { ret, notices: window.__sim.notices };
    });
    expect(bad2.ret).toBe(false);
    expect(bad2.notices[0]).toContain('C 必须大于 0');

    // V ≤ 0
    const bad3 = await page.evaluate(() => {
      const ret = window.__sim.setState({ vsrc_v: -1 });
      return { ret, notices: window.__sim.notices };
    });
    expect(bad3.ret).toBe(false);
    expect(bad3.notices[0]).toContain('源电压必须大于 0');

    // 拒绝之后页面依旧可用：改回合法值能恢复，整页仍在（无白屏）
    const ok = await page.evaluate(() => window.__sim.setState({ r_ohm: 900, c_uf: 1, l_mh: 0, vsrc_v: 5 }));
    expect(ok).toBe(true);
    expect(((await page.textContent('#read-tau')) ?? '').trim()).toBe('0.900 ms');
    const alive = await page.evaluate(() => ({
      panel: document.getElementById('panel')!.getBoundingClientRect().height,
      rows: document.querySelectorAll('#errtable-body tr').length,
    }));
    expect(alive.panel).toBeGreaterThan(200);
    expect(alive.rows).toBe(12);

    expectNoConsoleErrors(errs);
  });
});

// 让 Page 类型在各用例签名里可用（避免 unused import 告警）
export type _P = Page;
