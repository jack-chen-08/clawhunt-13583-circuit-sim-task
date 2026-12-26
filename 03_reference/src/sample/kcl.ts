// sample 层：数值质量度量 —— 观测收敛阶与探针闭式解。
// 残差（KCL 逐节点「流出为正」求和取最大绝对值）在 model/mna.ts::solveStep 内单点计算，
// 本文件不重复实现同一口径。
// 收敛阶口径：固定名义时长 480·dt = 1.2 ms，按 h = dt/ratio 分别推进 round(480·ratio) 步，
//            误差取末端时刻探针电压与闭式解之差，阶数 = log2(e(h) / e(h/2))。
import type { Method, Topology } from '../types';
import { rlcVoltage, rcCharge, rlStart } from '../model/analytic';
import { Runner } from '../integrate/stepper';

export interface ProbeTarget {
  topology: Topology;
  r_ohm: number;
  c_uf: number;
  l_mh: number;
  vsrc_v: number;
  t: number;
}

/** 探针节点电压的闭式解（与 model/analytic 同口径）。 */
export function probeAnalytic(p: ProbeTarget): number {
  if (p.topology === 'rc_charge') {
    return rcCharge(p.t, p.r_ohm * p.c_uf * 1e-6, p.vsrc_v, p.r_ohm).v;
  }
  if (p.topology === 'rl_start') {
    return rlStart(p.t, (p.l_mh * 1e-3) / p.r_ohm, p.vsrc_v, p.r_ohm).vR;
  }
  return rlcVoltage(p.t, p.vsrc_v, p.r_ohm, p.l_mh * 1e-3, p.c_uf * 1e-6);
}

export interface LadderPoint {
  /** 步长 h（s） */
  h: number;
  /** 步长相对 dt 的细分数（1 = dt, 2 = dt/2 …） */
  ratio: number;
  steps: number;
  tEnd: number;
  vNum: number;
  vExact: number;
  /**
   * 相对误差 |v_num − v_exact| / |v_exact|（与 baseline/kcl.err_ladder 同一口径）。
   * 取相对值而非绝对值：四档 h 不同但 tEnd 相同，误差随 h² 收缩，相对值才是可比的量。
   */
  err: number;
  /** 相对上一档的观测阶（首档为 NaN） */
  order: number;
}

export interface LadderConfig {
  topology: Topology;
  r_ohm: number;
  c_uf: number;
  l_mh: number;
  vsrc_v: number;
  method: Method;
  dt: number;
  ratios: number[];
  /**
   * 每档的步数（默认 2400 → 6 ms 整段，与 baseline/kcl.err_ladder 同口径）。
   * 每档跑满整段、按 24 步节拍取 100 个采样点，err 取采样点相对误差的最大值。
   */
  baseSteps?: number;
}

/** 四档步长梯队的误差与观测阶（Q3 的「观测阶 2.0±0.2」判据来源）。 */
export function orderLadder(cfg: LadderConfig): LadderPoint[] {
  const baseSteps = cfg.baseSteps ?? 2400;
  const out: LadderPoint[] = [];
  let prev: LadderPoint | null = null;
  for (const ratio of cfg.ratios) {
    const h = cfg.dt / ratio;
    const steps = Math.round(baseSteps * ratio);
    const r = new Runner({
      topology: cfg.topology,
      r_ohm: cfg.r_ohm,
      c_uf: cfg.c_uf,
      l_mh: cfg.l_mh,
      vsrc_v: cfg.vsrc_v,
      method: cfg.method,
      dt: h,
      stride: 24,
    });
    r.advance(steps);
    const probe = r.probe;
    const last = r.samples[r.samples.length - 1];
    const vNum = last.v[probe];
    const tEnd = steps * h;
    const vExact = probeAnalytic({
      topology: cfg.topology,
      r_ohm: cfg.r_ohm,
      c_uf: cfg.c_uf,
      l_mh: cfg.l_mh,
      vsrc_v: cfg.vsrc_v,
      t: tEnd,
    });
    // 逐采样点相对误差取最大（与 baseline 的 max_rel_err_v 同一算法：同一 h 下把 6 ms 整段走完，
    // 按 24 步节拍取 100 点，取 |v_num − v_exact| / |v_exact| 的最大值）。
    let errMax = 0;
    for (const smp of r.samples) {
      const ex = probeAnalytic({
        topology: cfg.topology,
        r_ohm: cfg.r_ohm,
        c_uf: cfg.c_uf,
        l_mh: cfg.l_mh,
        vsrc_v: cfg.vsrc_v,
        t: smp.t,
      });
      const e = ex !== 0 ? Math.abs(smp.v[probe] - ex) / Math.abs(ex) : Math.abs(smp.v[probe] - ex);
      if (e > errMax) errMax = e;
    }
    const pt: LadderPoint = {
      h,
      ratio,
      steps,
      tEnd,
      vNum,
      vExact,
      err: errMax,
      order: NaN,
    };
    if (prev !== null && pt.err > 0 && prev.err > 0) {
      pt.order = Math.log2(prev.err / pt.err);
    }
    out.push(pt);
    prev = pt;
  }
  return out;
}
