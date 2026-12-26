// model 层：闭式解析解（纯函数，不依赖任何状态与 DOM）。
// 三种拓扑：rc_charge（一阶 RC 充电）、rl_start（一阶 RL 起动）、rlc_step（二阶串联 RLC 阶跃）。
import type { RlcPeak, Topology } from '../types';

export const TAU_RATIO = 0.6321205588285577; // 1 - e^-1

export function rcCharge(t: number, tau: number, vsrc: number, rOhm: number): { v: number; iR: number } {
  const e = Math.exp(-t / tau);
  return { v: vsrc * (1 - e), iR: (vsrc / rOhm) * e };
}

export function rlStart(t: number, tau: number, vsrc: number, rOhm: number): { iL: number; vR: number } {
  const e = Math.exp(-t / tau);
  return { iL: (vsrc / rOhm) * (1 - e), vR: vsrc * e };
}

/** 二阶串联 RLC 阶跃响应的特征量：ζ、ωn、超调 Mp、峰值时刻 tp。 */
export function rlcPeak(vsrc: number, rOhm: number, lH: number, cF: number): RlcPeak {
  const wn = 1 / Math.sqrt(lH * cF);
  const zeta = (rOhm / 2) * Math.sqrt(cF / lH);
  if (zeta < 1) {
    const ve = zeta * wn;
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    return {
      zeta,
      wn,
      ve,
      wd,
      mp: Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)),
      tp: Math.PI / wd,
    };
  }
  return { zeta, wn, ve: zeta * wn, wd: 0, mp: 0, tp: 0 };
}

/** 二阶串联 RLC 的电容电压闭式解（阻尼比 <1 用欠阻尼式，≥1 用双实根/临界式）。 */
export function rlcVoltage(t: number, vsrc: number, rOhm: number, lH: number, cF: number): number {
  const p = rlcPeak(vsrc, rOhm, lH, cF);
  if (p.zeta < 1) {
    const e = Math.exp(-p.ve * t);
    return vsrc * (1 - e * (Math.cos(p.wd * t) + (p.ve / p.wd) * Math.sin(p.wd * t)));
  }
  if (Math.abs(p.zeta - 1) < 1e-12) {
    return vsrc * (1 - Math.exp(-p.wn * t) * (1 + p.wn * t));
  }
  const s = Math.sqrt(p.zeta * p.zeta - 1);
  const r1 = -p.wn * (p.zeta - s);
  const r2 = -p.wn * (p.zeta + s);
  return vsrc * (1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1));
}

/** 二阶 RLC 的电感电流闭式解 iL = C·dv/dt。 */
export function rlcCurrent(t: number, vsrc: number, rOhm: number, lH: number, cF: number): number {
  const p = rlcPeak(vsrc, rOhm, lH, cF);
  if (p.zeta < 1) {
    return (vsrc / (lH * p.wd)) * Math.exp(-p.ve * t) * Math.sin(p.wd * t);
  }
  return cF * ((rlcVoltage(t + 1e-9, vsrc, rOhm, lH, cF) - rlcVoltage(t - 1e-9, vsrc, rOhm, lH, cF)) / 2e-9);
}

export interface ClosedForm {
  topology: Topology;
  tau?: number;
  vss: number;
  i0: number;
  peak?: RlcPeak;
}

/** 面板「闭式解」栏所需的全部特征量（按拓扑分支）。 */
export function closedForm(topology: Topology, rOhm: number, cF: number, lH: number, vsrc: number): ClosedForm {
  if (topology === 'rc_charge') {
    return { topology, tau: rOhm * cF, vss: vsrc, i0: vsrc / rOhm };
  }
  if (topology === 'rl_start') {
    return { topology, tau: lH / rOhm, vss: 0, i0: 0 };
  }
  return {
    topology,
    vss: vsrc,
    i0: 0,
    peak: rlcPeak(vsrc, rOhm, lH, cF),
  };
}
