// 入口：把五层接起来、挂到 DOM、开窗子给测试钩子。
// 分层约定（标书 213 行）：model（网表/MNA/伴随模型/解析解）→ integrate（步长累加器）→
// sample（τ 拟合 / KCL 残差 / 激励）→ render（只读采样序列）→ ui（本目录）。
// 本文件是 ui 层里唯一碰 DOM 的地方；数值全部来自 engine 层的快照，不在这里重算。
import {
  buildErrorTable,
  buildSnapshot,
  loadAssets,
  PRESETS,
  sourceOf,
  type Assets,
  type ErrRow,
  type SimSnapshot,
  type UiState,
} from '../engine/engine';
import { Runner, simulate } from '../integrate/stepper';
import { StepAccumulator, type FrameBudget } from '../integrate/accumulator';
import { drawWaveform, waveBox, wavePercentOf, type WaveGeometry } from '../render/waveform';
import { drawKclChart, type KclGeometry } from '../render/kclChart';
import { schematicSvg } from '../render/schematic';
import { orderLadder, type LadderPoint } from '../sample/kcl';
import { generateStimulus, serializeStimulusCsv } from '../sample/generator';
import type { Method, Sample, Topology } from '../types';
import { fmtAmp, fmtMicro, fmtMilliH, fmtOhm, fmtPct, fmtRel, fmtTime, fmtVolt, sig3 } from './format';
import { buildErrorCsv, buildSampleCsv, errorRowCells, roundTripCheck, type SampleCsvRow } from './exportCsv';
import { buildQuery, parseUrlParams, SCALE_LADDER, type RoundTripResult } from './params';

const RECORD_MS = 6;
const X_MAX_MS = 6;

export interface LiveRun {
  samples: Sample[];
  steps: number;
  frames: number;
  totalDropped: number;
  budgetFirst: FrameBudget;
}

export interface CompareRow {
  name: string;
  closed: string;
  num: string;
  rel: string;
}

function median(xs: number[]): number {
  if (xs.length === 0) return NaN;
  const a = [...xs].sort((p, q) => p - q);
  const mid = a.length >> 1;
  return a.length % 2 === 1 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

export class App {
  assets: Assets;
  state: UiState;
  snap!: SimSnapshot;
  table: ErrRow[] = [];
  notices: string[] = [];
  live!: Runner;
  acc!: StepAccumulator;
  playedIndex = 0;
  playing = false;
  rafId = 0;
  lastTs = 0;
  fpsSamples: number[] = [];
  totalSteps = 2400;
  yMax = 6;
  waveGeo: WaveGeometry | null = null;
  kclGeo: KclGeometry | null = null;
  private tableCache = new Map<string, ErrRow[]>();

  constructor(assets: Assets) {
    this.assets = assets;
    const parsed = parseUrlParams(window.location.search);
    this.notices = [...parsed.notices];
    this.state = { ...PRESETS.rc, ...parsed.patch };
    this.totalSteps = Math.round((RECORD_MS * 1e-3) / assets.solver.dt_s);
    this.rebuild();
    this.bind();
    this.render();
    this.expose();
  }

  // ---------- 状态与重建 ----------

  private tableFor(method: Method): ErrRow[] {
    const hit = this.tableCache.get(method);
    if (hit) return hit;
    const rows = buildErrorTable(this.assets.sweep, this.assets.solver, method);
    this.tableCache.set(method, rows);
    return rows;
  }

  /** 重建快照与实时推进器（播放位置归零）。参数非法时由调用方先挡住。 */
  private rebuild(): void {
    this.snap = buildSnapshot(this.state, this.assets.stimulus);
    this.yMax = this.state.vsrc_v <= 6 ? 6 : Math.ceil(this.state.vsrc_v);
    this.table = this.tableFor(this.state.method);
    this.resetLive();
  }

  private resetLive(): void {
    this.stopLoop();
    this.live = new Runner({
      topology: this.snap.topology,
      r_ohm: this.state.r_ohm,
      c_uf: this.state.c_uf,
      l_mh: this.state.l_mh,
      vsrc_v: this.state.vsrc_v,
      method: this.state.method,
      src: sourceOf(this.state, this.assets.stimulus),
    });
    this.acc = new StepAccumulator(this.state.scale, this.assets.solver.step_cap_per_frame);
    this.playedIndex = 0;
    this.fpsSamples = [];
    this.lastTs = 0;
  }

  private stopLoop(): void {
    this.playing = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  /** 非法组合一律拒绝并给出可读提示，绝不带着 NaN 继续算。 */
  private validate(st: UiState): string[] {
    const out: string[] = [];
    if (!(st.r_ohm > 0)) out.push(`时间常数无定义：时间常数由 R·C 决定，R 必须大于 0（当前 R=${st.r_ohm} Ω），参数未改动`);
    if (st.c_uf < 0) out.push(`时间常数无定义：电容不能为负（当前 C=${st.c_uf} µF），参数未改动`);
    if (st.l_mh < 0) out.push(`时间常数无定义：电感不能为负（当前 L=${st.l_mh} mH），参数未改动`);
    if (st.c_uf === 0 && st.l_mh === 0) out.push('时间常数无定义：L = 0 时 C 必须大于 0，参数未改动');
    if (!(st.vsrc_v > 0)) out.push(`源电压必须大于 0（当前 V=${st.vsrc_v} V），参数未改动`);
    return out;
  }

  setState(patch: Partial<UiState>): boolean {
    const next: UiState = { ...this.state, ...patch };
    const problems = this.validate(next);
    if (problems.length > 0) {
      this.notices = problems;
      this.renderHint();
      return false;
    }
    const prev = this.state;
    this.state = next;
    this.notices = [];
    const scaleOnly = prev.scale !== next.scale && JSON.stringify({ ...prev, scale: next.scale }) === JSON.stringify(next);
    if (scaleOnly) {
      // 时间缩放只改每帧步数，dt 与已推进位置都不动
      this.acc.setScale(next.scale);
      this.pushUrl();
      this.renderControls();
      this.render();
      return true;
    }
    const wasPlaying = this.playing;
    this.rebuild();
    this.pushUrl();
    this.render();
    if (wasPlaying) this.play();
    return true;
  }

  applyPreset(name: 'rc' | 'rl' | 'rlc'): void {
    const wasPlaying = this.playing;
    this.state = { ...PRESETS[name], method: this.state.method, scale: this.state.scale };
    this.notices = [];
    this.rebuild();
    this.pushUrl();
    this.render();
    if (wasPlaying) this.play();
  }

  private pushUrl(): void {
    const q = buildQuery(this.state);
    window.history.replaceState(null, '', `${window.location.pathname}${q}`);
  }

  // ---------- 播放 ----------

  play(): void {
    if (this.playing) return;
    if (this.live.step >= this.totalSteps) this.resetLive();
    this.playing = true;
    this.lastTs = 0;
    this.rafId = requestAnimationFrame(this.tick);
    this.renderControls();
  }

  pause(): void {
    this.stopLoop();
    this.renderControls();
  }

  /** 单步：按固定步长推进一个采样周期（24 步 = 0.06 ms）。 */
  stepOnce(): void {
    this.stopLoop();
    if (this.live.step >= this.totalSteps) return;
    this.live.advanceTo(Math.min(this.totalSteps, this.live.step + 24));
    this.playedIndex = this.live.samples.length;
    this.render();
  }

  reset(): void {
    this.resetLive();
    this.render();
    this.renderControls();
  }

  private advanceOneFrame(): FrameBudget {
    const b = this.acc.nextFrame();
    const target = Math.min(this.totalSteps, this.live.step + b.steps);
    this.live.advanceTo(target);
    this.playedIndex = this.live.samples.length;
    return b;
  }

  private tick = (ts: number): void => {
    if (!this.playing) return;
    if (this.lastTs > 0) {
      const d = ts - this.lastTs;
      if (d > 0 && d < 500) this.fpsSamples.push(1000 / d);
    }
    this.lastTs = ts;
    this.advanceOneFrame();
    this.draw();
    this.renderReadouts();
    if (this.live.step >= this.totalSteps) {
      this.stopLoop();
      this.renderControls();
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);
  };

  // ---------- 渲染 ----------

  render(): void {
    this.draw();
    this.renderReadouts();
    this.renderCompare();
    this.renderTable();
    this.renderSchematic();
    this.renderControls();
    this.renderHint();
  }

  private renderHint(): void {
    const el = document.getElementById('hint');
    if (!el) return;
    const extra = this.state.vsrc_v > 6 ? `纵轴量程已按源电压抬到 0–${this.yMax} V（默认 0–6 V）。` : '';
    const msg = [...this.notices, extra].filter((s) => s !== '').join(' ');
    el.textContent = msg;
    el.className = msg === '' ? 'hint' : 'hint hint-show';
  }

  private renderControls(): void {
    const sl = (id: string, v: string) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el && el.value !== v) el.value = v;
    };
    const out = (id: string, v: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    sl('sl-r', String(this.state.r_ohm));
    sl('sl-c', String(this.state.c_uf));
    sl('sl-l', String(this.state.l_mh));
    sl('sl-v', String(this.state.vsrc_v));
    out('val-r', fmtOhm(this.state.r_ohm));
    out('val-c', fmtMicro(this.state.c_uf));
    out('val-l', fmtMilliH(this.state.l_mh));
    out('val-v', `${this.state.vsrc_v.toFixed(1)} V`);
    const sp = document.getElementById('sel-src') as HTMLSelectElement | null;
    if (sp && sp.value !== this.state.srcType) sp.value = this.state.srcType;
    const mp = document.getElementById('sel-method') as HTMLSelectElement | null;
    if (mp && mp.value !== this.state.method) mp.value = this.state.method;
    const sc = document.getElementById('sel-scale') as HTMLSelectElement | null;
    if (sc && Number(sc.value) !== this.state.scale) sc.value = String(this.state.scale);
    const pb = document.getElementById('btn-play');
    if (pb) pb.classList.toggle('active', this.playing);
    for (const n of ['rc', 'rl', 'rlc'] as const) {
      const b = document.getElementById('preset-' + n);
      if (!b) continue;
      const p = PRESETS[n];
      const on = p.r_ohm === this.state.r_ohm && p.c_uf === this.state.c_uf && p.l_mh === this.state.l_mh;
      b.classList.toggle('active', on);
    }
  }

  private crossing(): { t: number; v: number } | undefined {
    if (!this.snap.tau.enabled || !this.snap.tau.fit.found) return undefined;
    return { t: this.snap.tau.fit.tau, v: this.snap.tau.fit.threshold };
  }

  private draw(): void {
    const wave = document.getElementById('wave') as HTMLCanvasElement | null;
    if (!wave) return;
    const cross = this.crossing();
    const geo = drawWaveform(wave, this.snap.series, {
      playedIndex: this.playedIndex,
      yMax: this.yMax,
      xMaxMs: X_MAX_MS,
      thresholdV: cross ? cross.v : undefined,
      cross,
    });
    this.waveGeo = geo;

    const marker = document.getElementById('tau-marker');
    const markerText = document.getElementById('tau-marker-text');
    if (marker && markerText) {
      if (cross) {
        const pos = wavePercentOf(cross.t, cross.v, waveBox(), X_MAX_MS, this.yMax);
        marker.hidden = false;
        marker.style.left = `${pos.leftPct.toFixed(3)}%`;
        marker.style.top = `${pos.topPct.toFixed(3)}%`;
        // 穿越点读数：v 取阈值（=1−1/e 点的电压），i 取该点串联支路电流（RC 充电 i=(V−v)/R）
        const iCross = this.snap.topology === 'rc_charge' ? (this.state.vsrc_v - cross.v) / this.state.r_ohm : NaN;
        markerText.textContent = `τ = ${fmtTime(cross.t)} ｜ v = ${fmtVolt(cross.v)} · i = ${fmtAmp(iCross)}`;
      } else {
        marker.hidden = true;
      }
    }
    void geo;

    const kcl = document.getElementById('kcl') as HTMLCanvasElement | null;
    if (kcl) {
      const kg = drawKclChart(kcl, {
        residuals: this.snap.samples.map((s) => s.res),
        xMaxMs: X_MAX_MS,
        tol: this.assets.solver.kcl_tol,
      });
      this.kclGeo = kg;
      const lab = document.getElementById('kcl-ref-label');
      if (lab) {
        lab.style.top = `${kg.refPctTop.toFixed(3)}%`;
        lab.textContent = `1×10⁻⁹ A（阈值 ${this.assets.solver.kcl_tol.toExponential(0)} A）`;
      }
    }
  }

  private renderReadouts(): void {
    const set = (id: string, v: string) => {
      const el = document.getElementById(id);
      if (el && el.textContent !== v) el.textContent = v;
    };
    const s = this.snap;
    if (s.topology === 'rc_charge') {
      set('read-tau', s.tau.enabled && s.tau.fit.found ? fmtTime(s.tau.fit.tau) : '—');
    } else if (s.closed.tau !== undefined) {
      set('read-tau', fmtTime(s.closed.tau));
    } else {
      set('read-tau', '—（二阶无闭式 τ）');
    }
    set('read-vss', fmtVolt(s.closed.vss));
    set('read-mp', s.peak ? fmtPct(s.peak.mpNum) : '—');
    set('read-tp', s.peak ? fmtTime(s.peak.tpNum) : '—');
    set('read-i0', fmtAmp(s.i0));
    set('read-thr', s.tau.enabled ? fmtVolt(s.tau.fit.threshold) : '—');
    set('read-kcl', `${s.maxRes.toExponential(2)} A`);
    set('read-steps', `${this.live.step} / ${this.totalSteps}`);
    const fp = median(this.fpsSamples);
    set('read-fps', Number.isFinite(fp) ? `${fp.toFixed(1)} fps` : '—');
  }

  /** 对照面板行：闭式值 / 数值解 / 相对误差。 */
  compareRows(): CompareRow[] {
    const s = this.snap;
    const st = this.state;
    const last = s.samples[s.samples.length - 1];
    const vEnd = last.v[s.probe];
    // 相对误差分母取 |闭式值| 与 1e-6·V_src 的较大者：RL 的 v_R(6 ms) 已衰减到 ~1e-21 V，
    // 若直接以闭式值为分母会把 1e-21 级的差放大成天文数字（曾出现 4.7e8 %），没有可读性。
    const floor = 1e-6 * st.vsrc_v;
    const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), floor);
    const rows: CompareRow[] = [];
    if (s.topology === 'rc_charge') {
      const fit = s.tau.fit;
      rows.push({
        name: '时间常数 τ（插值拟合 vs R·C）',
        closed: fmtTime(s.tau.truth),
        num: fit.found ? fmtTime(fit.tau) : '—',
        rel: fit.found ? fmtRel(s.tau.relErrFit) : '—',
      });
      rows.push({
        name: '末点电压 v(6 ms)',
        closed: fmtVolt(s.series[s.series.length - 1].vExact),
        num: fmtVolt(vEnd),
        rel: fmtRel(rel(vEnd, s.series[s.series.length - 1].vExact)),
      });
      rows.push({
        name: '初始电压 v(0)',
        closed: fmtVolt(0),
        num: fmtVolt(s.series[0].vNum),
        rel: fmtRel(rel(s.series[0].vNum, 0)),
      });
    } else if (s.topology === 'rl_start') {
      rows.push({
        name: '时间常数 τ（L/R）',
        closed: fmtTime(s.closed.tau ?? NaN),
        num: '—（RL 无 63.2% 拟合口径）',
        rel: '—',
      });
      rows.push({
        name: '末点电压 v(6 ms)',
        closed: fmtVolt(s.series[s.series.length - 1].vExact),
        num: fmtVolt(vEnd),
        rel: fmtRel(rel(vEnd, s.series[s.series.length - 1].vExact)),
      });
      rows.push({
        name: '初始电压 v(0)',
        closed: fmtVolt(st.vsrc_v),
        num: fmtVolt(s.series[0].vNum),
        rel: fmtRel(rel(s.series[0].vNum, st.vsrc_v)),
      });
    } else if (s.peak) {
      rows.push({
        name: '超调量 Mp',
        closed: fmtPct(s.peak.mpClosed),
        num: fmtPct(s.peak.mpNum),
        rel: fmtRel(s.peak.mpRel),
      });
      rows.push({
        name: '峰值时刻 tp',
        closed: fmtTime(s.peak.tpClosed),
        num: fmtTime(s.peak.tpNum),
        rel: fmtRel(s.peak.tpRel),
      });
      rows.push({
        name: '末点电压 v(6 ms)',
        closed: fmtVolt(s.series[s.series.length - 1].vExact),
        num: fmtVolt(vEnd),
        rel: fmtRel(rel(vEnd, s.series[s.series.length - 1].vExact)),
      });
    } else if (s.topology === 'rlc_step') {
      // 过阻尼（ζ ≥ 1）时没有超调，取不到 Mp 峰值：仍给三列，明确写出判据而不是留空表。
      const z = s.closed.peak ? s.closed.peak.zeta : NaN;
      rows.push({
        name: '阻尼比 ζ（二阶判据）',
        closed: Number.isFinite(z) ? sig3(z).toFixed(3) : '—',
        num: 'ζ ≥ 1，过阻尼无超调',
        rel: '—',
      });
      rows.push({ name: '超调量 Mp', closed: fmtPct(0), num: '—', rel: '—' });
      rows.push({
        name: '末点电压 v(6 ms)',
        closed: fmtVolt(s.series[s.series.length - 1].vExact),
        num: fmtVolt(vEnd),
        rel: fmtRel(rel(vEnd, s.series[s.series.length - 1].vExact)),
      });
    }
    return rows;
  }

  private renderCompare(): void {
    const body = document.getElementById('compare-body');
    if (body) {
      body.innerHTML = this.compareRows()
        .map((r) => `<tr><td>${r.name}</td><td class="c-closed">${r.closed}</td><td class="c-num">${r.num}</td><td class="c-rel">${r.rel}</td></tr>`)
        .join('');
    }
    const f = document.getElementById('formula');
    if (f) f.innerHTML = this.formulaHtml();
  }

  /** 面板底部所展示的闭式公式（RC / RL 各三条；RLC 标注无闭式 τ 并给出 ζ、Mp）。 */
  formulaHtml(): string {
    const st = this.state;
    if (st.l_mh === 0) {
      return [
        '<div class="fm-title">本工况所用闭式公式（RC 充电）</div>',
        '<div class="fm-line"><code>τ = R·C</code></div>',
        '<div class="fm-line"><code>v_C(t) = V·(1 − exp(−t/τ))</code></div>',
        '<div class="fm-line"><code>i(t) = (V/R)·exp(−t/τ)</code></div>',
      ].join('');
    }
    if (st.c_uf === 0) {
      return [
        '<div class="fm-title">本工况所用闭式公式（RL 启动）</div>',
        '<div class="fm-line"><code>τ = L/R</code></div>',
        '<div class="fm-line"><code>i_L(t) = (V/R)·(1 − exp(−t/τ))</code></div>',
        '<div class="fm-line"><code>v_R(t) = V·exp(−t/τ)</code></div>',
      ].join('');
    }
    const r = st.r_ohm;
    const cF = st.c_uf * 1e-6;
    const lH = st.l_mh * 1e-3;
    const zeta = (r / 2) * Math.sqrt(cF / lH);
    const mp = zeta < 1 ? Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)) : NaN;
    return [
      '<div class="fm-title">L &gt; 0 且 C &gt; 0：二阶无闭式 τ（一阶 RC 公式不适用）</div>',
      '<div class="fm-line"><code>ζ = (R/2)·√(C/L)</code></div>',
      '<div class="fm-line"><code>Mp = exp(−πζ/√(1−ζ²))</code></div>',
      `<div class="fm-note">当前 ζ = ${zeta.toFixed(3)}${Number.isFinite(mp) ? `，Mp = ${(mp * 100).toFixed(2)} %` : '（ζ ≥ 1，无超调）'}</div>`,
    ].join('');
  }

  /** 表头三行说明（步长 / 方法 / 阈值）。 */
  tableNoteHtml(): string {
    const sv = this.assets.solver;
    const rows = this.table.filter((r) => !r.pass).length;
    return [
      `<div class="note-line">① 步长 dt = ${sv.dt_s.toExponential(1)} s（固定步长，每 24 步取一个采样点，6 ms 共 100 点）</div>`,
      `<div class="note-line">② 积分方法：${this.state.method === 'trapezoidal' ? '梯形法（trapezoidal）' : '后向欧拉（backward Euler）'}</div>`,
      `<div class="note-line">③ 误差阈值：τ_fit_tol = ${sv.tau_fit_tol.toExponential(0)}（相对误差，超阈行标红）；当前失败 ${rows} 行</div>`,
    ].join('');
  }

  private renderTable(): void {
    const body = document.getElementById('errtable-body');
    if (body) {
      body.innerHTML = this.table
        .map((r) => {
          const cells = errorRowCells(r)
            .map((c) => `<td>${c}</td>`)
            .join('');
          return `<tr class="${r.pass ? 'pass' : 'fail'}" data-row="${r.row}">${cells}</tr>`;
        })
        .join('');
    }
    const note = document.getElementById('errtable-note');
    if (note) note.innerHTML = this.tableNoteHtml();
    const fail = document.getElementById('errtable-fail');
    if (fail) {
      const bad = this.table.filter((r) => !r.pass).length;
      fail.textContent = `失败计数：${bad} / ${this.table.length}（阈值 ${this.assets.solver.tau_fit_tol.toExponential(0)}）`;
      fail.className = bad === 0 ? 'fail-count ok' : 'fail-count bad';
    }
  }

  private renderSchematic(): void {
    const el = document.getElementById('schematic');
    if (!el) return;
    el.innerHTML = schematicSvg({
      topology: this.snap.topology,
      r_ohm: this.state.r_ohm,
      c_uf: this.state.c_uf,
      l_mh: this.state.l_mh,
      vsrc_v: this.state.vsrc_v,
    });
  }

  // ---------- 导出 ----------

  sampleRows(): SampleCsvRow[] {
    return this.snap.samples.map((s, i) => ({
      t_s: s.t,
      v_probe_v: s.v[this.snap.probe],
      v_exact_v: this.snap.series[i + 1]?.vExact ?? NaN,
      i_r_a: s.iR,
      i_c_a: s.iC,
      i_l_a: s.iL,
      kcl_res_a: s.res,
    }));
  }

  errorCsv(): string {
    return buildErrorCsv(this.table);
  }

  sampleCsv(): string {
    return buildSampleCsv(this.sampleRows());
  }

  stimulusCsv(): string {
    return serializeStimulusCsv(this.assets.stimulus);
  }

  roundTrip(): RoundTripResult {
    return roundTripCheck(this.snap, this.sampleRows(), this.assets.stimulus);
  }

  // ---------- 测试钩子用的复算入口 ----------

  /** 与 rAF 循环同一套步长累加器，但不依赖 rAF 时序：确定性跑完 6 ms。 */
  runLive(scale?: number, method?: Method): LiveRun {
    const st: UiState = { ...this.state, scale: scale ?? this.state.scale, method: method ?? this.state.method };
    const topo: Topology = buildSnapshot(st, this.assets.stimulus).topology;
    const r = new Runner({
      topology: topo,
      r_ohm: st.r_ohm,
      c_uf: st.c_uf,
      l_mh: st.l_mh,
      vsrc_v: st.vsrc_v,
      method: st.method,
      src: sourceOf(st, this.assets.stimulus),
    });
    const acc = new StepAccumulator(st.scale, this.assets.solver.step_cap_per_frame);
    let frames = 0;
    let first: FrameBudget | null = null;
    while (r.step < this.totalSteps && frames < 100000) {
      const b = acc.nextFrame();
      if (!first) first = b;
      r.advanceTo(Math.min(this.totalSteps, r.step + b.steps));
      frames += 1;
    }
    return {
      samples: r.samples,
      steps: r.step,
      frames,
      totalDropped: acc.totalDropped,
      budgetFirst: first ?? { steps: 0, wanted: 0, rem: 0, dropped: 0 },
    };
  }

  /** 四档步长梯队：梯形法二阶、后向欧拉一阶。 */
  ladder(): { trap: LadderPoint[]; be: LadderPoint[] } {
    const base = {
      topology: this.snap.topology,
      r_ohm: this.state.r_ohm,
      c_uf: this.state.c_uf,
      l_mh: this.state.l_mh,
      vsrc_v: this.state.vsrc_v,
      dt: this.assets.solver.dt_s,
      ratios: [1, 2, 4, 8],
      baseSteps: 480,
    };
    return {
      trap: orderLadder({ ...base, method: 'trapezoidal' }),
      be: orderLadder({ ...base, method: 'be' }),
    };
  }

  perf(): { singleStepMs: number; fullRunMs: number; fpsMedian: number; fpsSamples: number } {
    const r = new Runner({
      topology: this.snap.topology,
      r_ohm: this.state.r_ohm,
      c_uf: this.state.c_uf,
      l_mh: this.state.l_mh,
      vsrc_v: this.state.vsrc_v,
      method: this.state.method,
      src: sourceOf(this.state, this.assets.stimulus),
    });
    const per: number[] = [];
    // 每块 400 步：单步耗时在 1e-3 ms 量级，而 performance.now() 在非隔离上下文只有 0.1 ms 分辨率，
    // 块太小会被量化成 0；块取 400 步后单步值可分辨，且取 10 块中的最小值为准（最小值受调度噪声影响最小）。
    for (let b = 0; b < 10; b++) {
      const t0 = performance.now();
      r.advance(400);
      per.push((performance.now() - t0) / 400);
    }
    const t1 = performance.now();
    simulate({
      topology: this.snap.topology,
      r_ohm: this.state.r_ohm,
      c_uf: this.state.c_uf,
      l_mh: this.state.l_mh,
      vsrc_v: this.state.vsrc_v,
      method: this.state.method,
      src: sourceOf(this.state, this.assets.stimulus),
    });
    const fullRunMs = performance.now() - t1;
    return {
      singleStepMs: Math.min(...per),
      fullRunMs,
      fpsMedian: median(this.fpsSamples),
      fpsSamples: this.fpsSamples.length,
    };
  }

  /**
   * 精度复核：对 cases.csv 的 12 行逐例跑一次参考解法（梯形法、dt 固定），
   * 返回「全程最大相对误差 |v_数值 − v_解析| / V_src」与「全程 KCL 最大残差」。
   * 用于 rubric Q1 / Q2：容差分别对齐 solver.json 的 tol_vs_analytic 与 kcl_tol。
   */
  precision(): { case_id: string; topology: string; n: number; maxRel: number; maxRes: number }[] {
    const out: { case_id: string; topology: string; n: number; maxRel: number; maxRes: number }[] = [];
    for (const c of this.assets.cases.rows) {
      const st: UiState = {
        ...PRESETS.rc,
        r_ohm: c.r_ohm,
        c_uf: c.c_uf,
        l_mh: c.l_mh,
        vsrc_v: c.vsrc_v,
        srcType: 'step',
        method: 'trapezoidal',
        scale: 1,
      };
      const snap = buildSnapshot(st, this.assets.stimulus);
      let maxRel = 0;
      for (const p of snap.series) maxRel = Math.max(maxRel, Math.abs(p.vNum - p.vExact) / c.vsrc_v);
      let maxRes = snap.maxRes;
      for (const s of snap.samples) maxRes = Math.max(maxRes, Math.abs(s.res));
      out.push({ case_id: c.case_id, topology: snap.topology, n: snap.samples.length, maxRel, maxRes });
    }
    return out;
  }

  stimulusWithSeed(seed: number): number[] {
    return generateStimulus(seed).vIn;
  }

  // ---------- DOM 绑定 ----------

  private bind(): void {
    const onInput = (id: string, key: 'r_ohm' | 'c_uf' | 'l_mh' | 'vsrc_v') => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el) return;
      el.addEventListener('input', () => {
        this.setState({ [key]: Number(el.value) } as Partial<UiState>);
      });
    };
    onInput('sl-r', 'r_ohm');
    onInput('sl-c', 'c_uf');
    onInput('sl-l', 'l_mh');
    onInput('sl-v', 'vsrc_v');

    for (const n of ['rc', 'rl', 'rlc'] as const) {
      document.getElementById('preset-' + n)?.addEventListener('click', () => this.applyPreset(n));
    }

    const src = document.getElementById('sel-src') as HTMLSelectElement | null;
    src?.addEventListener('change', () => this.setState({ srcType: src.value as UiState['srcType'] }));
    const me = document.getElementById('sel-method') as HTMLSelectElement | null;
    me?.addEventListener('change', () => this.setState({ method: me.value as Method }));
    const sc = document.getElementById('sel-scale') as HTMLSelectElement | null;
    sc?.addEventListener('change', () => {
      const v = Number(sc.value);
      if (SCALE_LADDER.includes(v)) this.setState({ scale: v });
    });

    document.getElementById('btn-play')?.addEventListener('click', () => this.play());
    document.getElementById('btn-pause')?.addEventListener('click', () => this.pause());
    document.getElementById('btn-step')?.addEventListener('click', () => this.stepOnce());
    document.getElementById('btn-reset')?.addEventListener('click', () => this.reset());

    document.getElementById('btn-export-table')?.addEventListener('click', () => {
      this.download('error_table.csv', this.errorCsv());
    });
    document.getElementById('btn-export-samples')?.addEventListener('click', () => {
      this.download('samples.csv', this.sampleCsv());
    });
    document.getElementById('btn-export-stimulus')?.addEventListener('click', () => {
      this.download('stimulus_roundtrip.csv', this.stimulusCsv());
    });
    document.getElementById('btn-roundtrip')?.addEventListener('click', () => {
      const rt = this.roundTrip();
      this.notices = [
        `读回校验：激励 ${rt.stimulus.matched}/${rt.stimulus.n} 点一致（${rt.stimulus.ok ? '通过' : '不通过'}）；` +
          `采样 ${rt.samples.matched}/${rt.samples.n} 点一致（${rt.samples.ok ? '通过' : '不通过'}）`,
      ];
      this.renderHint();
    });
  }

  private download(name: string, text: string): void {
    (window as unknown as { __lastDownload: { name: string; text: string } }).__lastDownload = { name, text };
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 0);
  }

  private expose(): void {
    const app = this;
    (window as unknown as { __sim: unknown }).__sim = {
      get state() {
        return app.state;
      },
      get snap() {
        return app.snap;
      },
      get table() {
        return app.table;
      },
      get notices() {
        return app.notices;
      },
      get playedIndex() {
        return app.playedIndex;
      },
      solver: this.assets.solver,
      cases: this.assets.cases,
      sweep: this.assets.sweep,
      stimulus: this.assets.stimulus,
      ready: true,
      setState: (p: Partial<UiState>) => app.setState(p),
      applyPreset: (n: 'rc' | 'rl' | 'rlc') => app.applyPreset(n),
      play: () => app.play(),
      pause: () => app.pause(),
      stepOnce: () => app.stepOnce(),
      reset: () => app.reset(),
      samples: () => app.snap.samples,
      series: () => app.snap.series,
      live: () => app.live,
      runLive: (scale?: number, method?: Method) => app.runLive(scale, method),
      ladder: () => app.ladder(),
      perf: () => app.perf(),
      roundTrip: () => app.roundTrip(),
      errorCsv: () => app.errorCsv(),
      sampleCsv: () => app.sampleCsv(),
      stimulusCsv: () => app.stimulusCsv(),
      sampleRows: () => app.sampleRows(),
      compareRows: () => app.compareRows(),
      formulaHtml: () => app.formulaHtml(),
      tableNoteHtml: () => app.tableNoteHtml(),
      stimulusWithSeed: (seed: number) => app.stimulusWithSeed(seed),
      precision: () => app.precision(),
      median: (xs: number[]) => median(xs),
      waveGeo: () => app.waveGeo,
      kclGeo: () => app.kclGeo,
    };
  }
}

export async function bootstrap(): Promise<void> {
  const assets = await loadAssets();
  new App(assets);
}
