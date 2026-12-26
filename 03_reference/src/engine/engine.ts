// engine：把 model / integrate / sample 三层接起来，产出「一次参数状态下的全部可验证量」。
// 这一层不含任何 DOM 与绘制代码，Node 侧（tests / tools）可直接 import 复算。
import { probeNode } from '../model/netlist';
import { closedForm, rcCharge, rlStart, rlcVoltage, TAU_RATIO, type ClosedForm } from '../model/analytic';
import { Runner, simulate, stepSource, pulseSource } from '../integrate/stepper';
import { fitTau, nearestStepTau, relErr, type TauFit } from '../sample/taufit';
import { parseCasesCsv, parseSweepCsv, type ParsedCases, type SweepRow } from '../model/parseCases';
import { parseStimulusCsv, stimulusSource, type StimulusSeries } from '../sample/stimulus';
import type { Method, Sample, SolverConfig, SrcType, Topology } from '../types';

export interface UiState {
  r_ohm: number;
  c_uf: number;
  l_mh: number;
  vsrc_v: number;
  srcType: SrcType;
  method: Method;
  scale: number;
}

export const PRESETS: Record<'rc' | 'rl' | 'rlc', UiState> = {
  rc: { r_ohm: 1000, c_uf: 1, l_mh: 0, vsrc_v: 5, srcType: 'step', method: 'trapezoidal', scale: 1 },
  rl: { r_ohm: 800, c_uf: 0, l_mh: 100, vsrc_v: 5, srcType: 'step', method: 'trapezoidal', scale: 1 },
  rlc: { r_ohm: 400, c_uf: 1, l_mh: 100, vsrc_v: 5, srcType: 'step', method: 'trapezoidal', scale: 1 },
};

export function deriveTopology(st: UiState): Topology {
  if (st.l_mh > 0 && st.c_uf > 0) return 'rlc_step';
  if (st.l_mh > 0 && st.c_uf === 0) return 'rl_start';
  if (st.l_mh === 0 && st.c_uf > 0) return 'rc_charge';
  throw new Error(`参数组合无法构成合法拓扑：L=${st.l_mh} mH，C=${st.c_uf} µF（至少一路非零）`);
}

export function sourceOf(st: UiState, stimulus: StimulusSeries | null): (t: number) => number {
  if (st.srcType === 'pulse') return pulseSource(st.vsrc_v, 3e-3);
  if (st.srcType === 'pl') {
    if (!stimulus) throw new Error('缺少 stimulus.csv，无法构造分段线性激励');
    return stimulusSource(stimulus);
  }
  return stepSource(st.vsrc_v);
}

export interface PlotPoint {
  t: number;
  vNum: number;
  vExact: number;
}

export interface PeakStats {
  enabled: boolean;
  vMax: number;
  mpNum: number;
  mpClosed: number;
  tpNum: number;
  tpClosed: number;
  mpRel: number;
  tpRel: number;
}

export interface TauStats {
  enabled: boolean;
  fit: TauFit;
  truth: number;
  nearest: number;
  relErrFit: number;
  relErrNearest: number;
}

export interface SimSnapshot {
  state: UiState;
  topology: Topology;
  probe: number;
  samples: Sample[];
  series: PlotPoint[];
  maxRes: number;
  maxResRecomputed: number;
  closed: ClosedForm;
  tau: TauStats;
  peak: PeakStats | null;
  i0: number;
  nSamples: number;
}

function exactAt(st: UiState, topology: Topology, t: number): number {
  const cF = st.c_uf * 1e-6;
  const lH = st.l_mh * 1e-3;
  if (topology === 'rc_charge') return rcCharge(t, st.r_ohm * cF, st.vsrc_v, st.r_ohm).v;
  if (topology === 'rl_start') return rlStart(t, lH / st.r_ohm, st.vsrc_v, st.r_ohm).vR;
  return rlcVoltage(t, st.vsrc_v, st.r_ohm, lH, cF);
}

export function buildSnapshot(st: UiState, stimulus: StimulusSeries | null): SimSnapshot {
  const topology = deriveTopology(st);
  const probe = probeNode(topology);
  const src = sourceOf(st, stimulus);
  const sim = simulate({
    topology,
    r_ohm: st.r_ohm,
    c_uf: st.c_uf,
    l_mh: st.l_mh,
    vsrc_v: st.vsrc_v,
    method: st.method,
    src,
  });
  const samples = sim.samples;
  const closed = closedForm(topology, st.r_ohm, st.c_uf * 1e-6, st.l_mh * 1e-3, st.vsrc_v);

  const series: PlotPoint[] = [
    { t: 0, vNum: sim.v0[probe], vExact: 0 },
    ...samples.map((s) => ({ t: s.t, vNum: s.v[probe], vExact: exactAt(st, topology, s.t) })),
  ];

  const tauEnabled = topology === 'rc_charge' && st.srcType === 'step';
  const truth = st.r_ohm * st.c_uf * 1e-6;
  let tau: TauStats;
  if (tauEnabled) {
    const fit = fitTau(samples, probe, st.vsrc_v, TAU_RATIO);
    const nearest = nearestStepTau(samples, probe, st.vsrc_v, TAU_RATIO);
    tau = {
      enabled: true,
      fit,
      truth,
      nearest,
      relErrFit: fit.found ? relErr(fit.tau, truth) : NaN,
      relErrNearest: relErr(nearest, truth),
    };
  } else {
    tau = {
      enabled: false,
      fit: { found: false, tau: NaN, threshold: 0, stepLow: -1, stepHigh: -1, vLow: NaN, vHigh: NaN, frac: NaN, deg: 0 },
      truth,
      nearest: NaN,
      relErrFit: NaN,
      relErrNearest: NaN,
    };
  }

  let peak: PeakStats | null = null;
  if (topology === 'rlc_step' && st.srcType === 'step' && closed.peak && closed.peak.zeta < 1) {
    let kMax = 0;
    for (let k = 0; k < series.length; k++) {
      if (series[k].vNum > series[kMax].vNum) kMax = k;
    }
    const vMaxRaw = series[kMax].vNum;
    const tMaxRaw = series[kMax].t;
    // 三点抛物线细化峰值：采样间距 0.06 ms 下直接取采样点峰值会把 tp 打偏 1~3%
    let vMax = vMaxRaw;
    let tMax = tMaxRaw;
    if (kMax > 0 && kMax < series.length - 1) {
      const h = series[kMax].t - series[kMax - 1].t;
      const a = series[kMax - 1].vNum;
      const b = series[kMax].vNum;
      const c = series[kMax + 1].vNum;
      const den = a - 2 * b + c;
      if (den < 0) {
        const d = ((a - c) * h) / (2 * den);
        vMax = b - ((a - c) * (a - c)) / (8 * den);
        tMax = series[kMax].t + d;
      }
    }
    const mpNum = (vMax - st.vsrc_v) / st.vsrc_v;
    peak = {
      enabled: true,
      vMax,
      mpNum,
      mpClosed: closed.peak.mp,
      tpNum: tMax,
      tpClosed: closed.peak.tp,
      mpRel: relErr(mpNum, closed.peak.mp),
      tpRel: relErr(tMax, closed.peak.tp),
    };
  }

  return {
    state: { ...st },
    topology,
    probe,
    samples,
    series,
    maxRes: sim.maxRes,
    maxResRecomputed: sim.maxRes,
    closed,
    tau,
    peak,
    i0: closed.i0,
    nSamples: samples.length,
  };
}

export interface ErrRow {
  row: number;
  r_ohm: number;
  c_uf: number;
  vsrc_v: number;
  tauClosed: number;
  tauFit: number;
  relErr: number;
  pass: boolean;
}

/** 误差表：对 sweep.csv 的 12 行逐行跑 RC 充电、拟 τ、与闭式 τ 比对。 */
export function buildErrorTable(sweep: SweepRow[], solver: SolverConfig, method: Method): ErrRow[] {
  const out: ErrRow[] = [];
  for (const s of sweep) {
    const sim = simulate({
      topology: 'rc_charge',
      r_ohm: s.r_ohm,
      c_uf: s.c_uf,
      l_mh: 0,
      vsrc_v: s.vsrc_v,
      method,
      src: stepSource(s.vsrc_v),
    });
    const fit = fitTau(sim.samples, 2, s.vsrc_v, TAU_RATIO);
    const tauClosed = closedForm('rc_charge', s.r_ohm, s.c_uf * 1e-6, 0, s.vsrc_v).tau as number;
    const e = fit.found ? relErr(fit.tau, tauClosed) : NaN;
    out.push({
      row: s.row,
      r_ohm: s.r_ohm,
      c_uf: s.c_uf,
      vsrc_v: s.vsrc_v,
      tauClosed,
      tauFit: fit.tau,
      relErr: e,
      pass: Number.isFinite(e) && e <= solver.tau_fit_tol,
    });
  }
  return out;
}

export interface Assets {
  solver: SolverConfig;
  cases: ParsedCases;
  sweep: SweepRow[];
  stimulus: StimulusSeries;
}

export async function loadAssets(): Promise<Assets> {
  const [solverTxt, casesTxt, sweepTxt, stimTxt] = await Promise.all([
    fetch('/solver.json').then((r) => r.text()),
    fetch('/cases.csv').then((r) => r.text()),
    fetch('/sweep.csv').then((r) => r.text()),
    fetch('/stimulus.csv').then((r) => r.text()),
  ]);
  const solver = JSON.parse(solverTxt) as SolverConfig;
  const cases = parseCasesCsv(casesTxt, solver.defaults);
  const sweep = parseSweepCsv(sweepTxt);
  const stimulus = parseStimulusCsv(stimTxt);
  return { solver, cases, sweep, stimulus };
}

export interface CsvSampleRow {
  t_s: number;
  v_probe_v: number;
  v_exact_v: number;
  i_r_a: number;
  i_c_a: number;
  i_l_a: number;
  kcl_res_a: number;
}

export function toCsvRows(snap: SimSnapshot): CsvSampleRow[] {
  return snap.samples.map((s) => ({
    t_s: s.t,
    v_probe_v: s.v[snap.probe],
    v_exact_v: exactAt(snap.state, snap.topology, s.t),
    i_r_a: s.iR,
    i_c_a: s.iC,
    i_l_a: s.iL,
    kcl_res_a: s.res,
  }));
}

export { Runner };
