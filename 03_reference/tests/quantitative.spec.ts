// 定量类 rubric 的可自动化断言：Q1–Q4。
// 判据落在随包基线 baseline/circuit_baseline.json 与 02_input/params/sweep.csv 上，不给手写常量。
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { test, expect } from '@playwright/test';
import { expectNoConsoleErrors, open } from './helpers';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const BASE = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline', 'circuit_baseline.json'), 'utf8'));
const SWEEP = JSON.parse(JSON.stringify(BASE.sweep)) as {
  row: number;
  r_ohm: number;
  c_uf: number;
  vsrc_v: number;
  tau_closed_s: number;
  tau_fit_s: number;
  rel_err: number;
  tau_nearest_s: number;
}[];
const TH = BASE.meta.thresholds as {
  kcl_tol: number;
  tol_vs_analytic: number;
  tol_vs_oracle: number;
  tau_fit_tol: number;
  order_expected: number;
  fps_floor: number;
  step_ms_ceiling: number;
};

/** 相对误差，分母设下限，避免把 1e-21 级的量放大成天文数字。 */
function relErr(a: number, b: number, vref = 5): number {
  return Math.abs(a - b) / Math.max(Math.abs(b), 1e-6 * vref);
}

test.describe('定量 Q', () => {
  test('Q1 12 行时间常数误差表：行序同 sweep.csv，每行相对误差 ≤1e-3，失败计数为 0', async ({ page }) => {
    const errs = await open(page);

    const table = await page.evaluate(() => window.__sim.table);
    const tol = await page.evaluate(() => window.__sim.solver.tau_fit_tol);
    expect(tol).toBe(TH.tau_fit_tol);

    // 行数与基线、与 sweep.csv 一致
    const sweepCsv = fs
      .readFileSync(path.join(ROOT, '..', '02_input', 'params', 'sweep.csv'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.split(','));
    expect(sweepCsv.length).toBe(1 + 12);
    expect(table.length).toBe(12);
    expect(SWEEP.length).toBe(12);

    let fails = 0;
    for (let i = 0; i < 12; i++) {
      const t = table[i];
      const b = SWEEP[i];
      const csv = sweepCsv[i + 1];
      // 行序与 sweep.csv 一致（电阻/电容/源电压逐行对齐）
      expect(t.r_ohm, `第 ${i + 1} 行电阻与 sweep.csv 不一致`).toBe(Number(csv[0]));
      expect(t.c_uf).toBe(Number(csv[1]));
      expect(t.vsrc_v).toBe(Number(csv[2]));
      expect(t.r_ohm).toBe(b.r_ohm);
      expect(t.c_uf).toBe(b.c_uf);
      expect(t.vsrc_v).toBe(b.vsrc_v);
      // 闭式时间常数与基线逐位一致（τ = R·C）
      expect(relErr(t.tauClosed, b.tau_closed_s, 1)).toBeLessThan(1e-12);
      // 拟合相对误差在阈值内，且与基线同向（基线自己也算得过来）
      expect(t.relErr, `第 ${i + 1} 行相对误差 ${t.relErr} 超阈`).toBeLessThanOrEqual(TH.tau_fit_tol);
      expect(b.rel_err).toBeLessThanOrEqual(TH.tau_fit_tol);
      expect(t.relErr).toBeLessThanOrEqual(TH.tau_fit_tol);
      expect(Math.abs(t.tauFit - b.tau_closed_s) / b.tau_closed_s).toBeLessThanOrEqual(TH.tau_fit_tol);
      if (!t.pass) fails++;
    }
    expect(fails, '误差表内有超阈行').toBe(0);

    // 页面上的失败计数位与 DOM 行数咬合
    expect(((await page.textContent('#errtable-fail')) ?? '').trim()).toContain('0 / 12');
    expect(await page.locator('#errtable-body tr').count()).toBe(12);
    const redRows = await page.locator('#errtable-body tr.err').count();
    expect(redRows, '阈值内却有标红行').toBe(0);

    expectNoConsoleErrors(errs);
  });

  test('Q2 12 个工况对 oracle 复算：节点电压与支路电流相对误差 ≤0.5%', async ({ page }) => {
    const errs = await open(page);

    let worstV = 0;
    let worstI = 0;
    let worstCase = '';
    for (const c of BASE.cases) {
      const live = await page.evaluate((cs) => {
        const sim = window.__sim;
        // rl_start 的 C 列不进网表（见 src/model/parseCases.ts 注释），要复现基线就得把它置 0，
        // 否则状态推导会把 L>0 且 C>0 判成二阶 RLC。srcType 取素材里的值（step / pulse / pl）。
        const ok = sim.setState({
          r_ohm: cs.r_ohm,
          c_uf: cs.topology === 'rl_start' ? 0 : cs.c_uf,
          l_mh: cs.l_mh,
          vsrc_v: cs.vsrc_v,
          srcType: cs.src_type,
          method: 'trapezoidal',
          scale: 1,
        });
        const run = sim.runLive(1, 'trapezoidal');
        return { ok, samples: run.samples, topo: sim.snap.topology };
      }, c);

      expect(live.ok, `${c.case_id} 参数被拒绝`).toBe(true);
      expect(live.topo).toBe(c.topology);
      expect(live.samples.length).toBe(100);

      for (const pr of c.probes) {
        const idx = pr.step / 24 - 1;
        expect(Number.isInteger(idx)).toBe(true);
        const s = live.samples[idx];
        // 节点电压：我们的 v[] 索引 0 为地，基线 v_fine 是节点 1..N 的列表
        for (let n = 0; n < pr.v_fine.length; n++) {
          const e = relErr(s.v[n + 1], pr.v_fine[n], c.vsrc_v);
          if (e > worstV) {
            worstV = e;
            worstCase = `${c.case_id}@step${pr.step}`;
          }
          expect(e, `${c.case_id} 第 ${pr.step} 步节点 ${n + 1} 电压相对误差 ${e}`).toBeLessThanOrEqual(TH.tol_vs_oracle);
        }
        // 支路电流（符号取向不同，比绝对值）
        const pairs: [number, number][] = [];
        if (pr.cur_fine.R !== undefined) pairs.push([s.iR, pr.cur_fine.R]);
        if (pr.cur_fine.C !== undefined) pairs.push([s.iC, pr.cur_fine.C]);
        if (pr.cur_fine.L !== undefined) pairs.push([s.iL, pr.cur_fine.L]);
        for (const [mine, ref] of pairs) {
          const e = relErr(Math.abs(mine), Math.abs(ref), Math.max(Math.abs(c.vsrc_v), 1e-3) / 1000);
          if (e > worstI) worstI = e;
          expect(e, `${c.case_id} 第 ${pr.step} 步支路电流相对误差 ${e}`).toBeLessThanOrEqual(TH.tol_vs_oracle);
        }
      }
    }
    console.log(`Q2 最坏节点电压相对误差 ${worstV.toExponential(3)}（${worstCase}），最坏支路电流 ${worstI.toExponential(3)}`);
    expect(worstV).toBeLessThan(TH.tol_vs_oracle);

    // 基线自带的 max_rel_err_v（对闭式解的误差）在 RC 工况上同样在 0.5% 内（两边不打架）；
    // pulse / pl 激励没有闭式解，RL 的 v_R 在 6 ms 衰减到 ~1e-21 V，该字段为空或不可比，故只查 RC。
    for (const c of BASE.cases) {
      if (c.topology !== 'rc_charge' || c.max_rel_err_v === null) continue;
      expect(c.max_rel_err_v, `${c.case_id} 基线自身超阈`).toBeLessThanOrEqual(TH.tol_vs_oracle);
    }

    expectNoConsoleErrors(errs);
  });

  test('Q3 KCL 残差 ≤1e-9 安、梯形法观测阶 2.0±0.2、步长加倍误差降到 1/4', async ({ page }) => {
    const errs = await open(page);

    const p = await page.evaluate(() => {
      const sim = window.__sim;
      const lad = sim.ladder();
      return {
        prec: sim.precision(),
        maxRes: sim.snap.maxRes,
        kclTol: sim.solver.kcl_tol,
        trap: lad.trap,
      };
    });
    expect(p.kclTol).toBe(TH.kcl_tol);

    // 默认工况 + 全部 12 个工况的逐节点残差
    expect(p.maxRes).toBeLessThanOrEqual(TH.kcl_tol);
    for (const row of p.prec) {
      expect(row.maxRes, `${row.case_id} 残差 ${row.maxRes} 超阈`).toBeLessThanOrEqual(TH.kcl_tol);
    }
    // 基线里的 kcl_max_a 同样在阈值内
    expect(BASE.kcl.kcl_max_a).toBeLessThanOrEqual(TH.kcl_tol);
    for (const c of BASE.cases) expect(c.kcl_max_a).toBeLessThanOrEqual(TH.kcl_tol);

    // 观测阶：四档步长（dt, dt/2, dt/4, dt/8）三对相邻比值
    expect(p.trap.length).toBe(4);
    const orders = p.trap.map((x) => x.order as number).filter((o) => Number.isFinite(o));
    expect(orders.length).toBe(3);
    for (const o of orders) {
      expect(o, `观测阶 ${o} 偏离 2.0`).toBeGreaterThan(TH.order_expected - 0.2);
      expect(o).toBeLessThan(TH.order_expected + 0.2);
    }
    // 误差随步长单调下降且逐档约 1/4
    const errsTrap = p.trap.map((x) => Math.abs(x.err));
    for (let i = 1; i < errsTrap.length; i++) {
      expect(errsTrap[i]).toBeLessThan(errsTrap[i - 1]);
      const ratio = errsTrap[i - 1] / errsTrap[i];
      expect(ratio, `第 ${i} 档误差比 ${ratio} 不在 3.5–4.5`).toBeGreaterThan(3.5);
      expect(ratio).toBeLessThan(4.5);
    }
    // 与基线误差阶梯同量级（差 ≤5%）
    for (let i = 0; i < 4; i++) {
      const mine = errsTrap[i];
      const ref = BASE.kcl.err_ladder[i];
      expect(Math.abs(mine - ref) / ref, `第 ${i} 档误差与基线差 ${Math.abs(mine - ref) / ref}`).toBeLessThan(0.05);
    }

    expectNoConsoleErrors(errs);
  });

  test('Q4 性能预算：FPS 中位数 ≥55、单步 ≤0.08 毫秒、整段 2000 步 ≤0.2 秒', async ({ page }) => {
    const errs = await open(page);

    const floor = await page.evaluate(() => window.__sim.solver.fps_floor);
    expect(floor).toBe(TH.fps_floor);

    // 帧率窗口：播放 1.2 s 记一段中位数；过不了就再取一段（排除首段预热抖动），记录两段各自结果
    const rounds: number[] = [];
    for (let i = 0; i < 2; i++) {
      await page.click('#btn-play');
      await page.waitForTimeout(1200);
      await page.click('#btn-pause');
      await page.waitForTimeout(100);
      const perf = await page.evaluate(() => window.__sim.perf());
      rounds.push(perf.fpsMedian);
      if (perf.fpsMedian >= TH.fps_floor) break;
      await page.click('#btn-reset');
      await page.waitForTimeout(120);
    }
    console.log(`Q4 帧率中位数（各轮）＝ ${rounds.map((x) => x.toFixed(1)).join(' / ')}`);

    const final = await page.evaluate(() => window.__sim.perf());
    expect(final.fpsSamples, '帧率采样数太少，中位数不可信').toBeGreaterThanOrEqual(20);
    expect(rounds[rounds.length - 1], `FPS 中位数 ${rounds.join('/')} 低于 ${TH.fps_floor}`).toBeGreaterThanOrEqual(TH.fps_floor);
    expect(final.singleStepMs, `单步 ${final.singleStepMs} ms 超过 ${TH.step_ms_ceiling} ms`).toBeLessThanOrEqual(TH.step_ms_ceiling);
    expect(final.fullRunMs, `整段 ${final.fullRunMs} ms 超过 200 ms`).toBeLessThanOrEqual(200);

    expectNoConsoleErrors(errs);
  });
});
