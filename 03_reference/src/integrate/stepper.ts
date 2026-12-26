// integrate 层：时间推进器（步长累加器 + 单步积分 + 采样节拍记录）。
// 采样节拍：每 SAMPLE_STRIDE（24）步取一个点 → 0.06 ms 一点，6 ms 整段 100 点。
import { buildNetlist, checkNetlist } from '../model/netlist';
import { assembleBase, initOperatingPoint, toSample } from '../model/mna';
import { trapStep } from './trap';
import { beStep } from './be';
import type { MnaContext, OpPoint, StepState } from '../model/mna';
import type { Method, Sample } from '../types';
import { StepAccumulator } from './accumulator';

export const DT_DEFAULT = 2.5e-6;
export const SAMPLE_STRIDE_DEFAULT = 24;
export const RECORD_MS_DEFAULT = 6;
export const STEP_CAP_DEFAULT = 8;

export interface RunRequest {
  topology: 'rc_charge' | 'rl_start' | 'rlc_step';
  r_ohm: number;
  c_uf: number;
  l_mh: number;
  vsrc_v: number;
  method?: Method;
  dt?: number;
  stride?: number;
  recordMs?: number;
  /** 激励函数：给时刻 t 返回源电压（V） */
  src?: (t: number) => number;
}

export interface SimResult {
  samples: Sample[];
  /** 全段最大 KCL 残差（A） */
  maxRes: number;
  steps: number;
  tEnd: number;
  /** t=0 的一致化初值点（探针节点电压与电阻电流） */
  v0: number[];
  i0: number;
}

export class Runner {
  ctx: MnaContext;
  state: StepState;
  op: OpPoint;
  dt: number;
  stride: number;
  method: Method;
  src: (t: number) => number;
  step = 0;
  t = 0;
  samples: Sample[] = [];
  maxRes = 0;
  probe: number;

  constructor(req: RunRequest) {
    const nl = buildNetlist(req);
    checkNetlist(nl);
    this.ctx = assembleBase(nl);
    this.dt = req.dt ?? DT_DEFAULT;
    this.stride = req.stride ?? SAMPLE_STRIDE_DEFAULT;
    this.method = req.method ?? 'trapezoidal';
    this.src = req.src ?? (() => req.vsrc_v);
    this.probe = nl.topology === 'rlc_step' ? 3 : 2;
    // 一致化初值：t=0 的直流工作点（电容短路、电感开路）
    this.op = initOperatingPoint(nl, this.src(0));
    this.state = this.op.state;
  }

  /** 推进 n 个整步，按节拍记录采样点。 */
  advance(n: number): void {
    for (let i = 0; i < n; i++) {
      this.t += this.dt;
      const src = this.src(this.t);
      const o =
        this.method === 'trapezoidal'
          ? trapStep(this.ctx, this.state, this.dt, src)
          : beStep(this.ctx, this.state, this.dt, src);
      this.step += 1;
      if (o.res > this.maxRes) this.maxRes = o.res;
      if (this.step % this.stride === 0) this.samples.push(toSample(this.step, this.t, o));
    }
  }

  advanceTo(targetStep: number): void {
    if (targetStep > this.step) this.advance(targetStep - this.step);
  }

  get probeVoltage(): number {
    return this.samples.length ? this.samples[this.samples.length - 1].v[this.probe] : this.op.v[this.probe];
  }
}

export function simulate(req: RunRequest): SimResult {
  const r = new Runner(req);
  const recordMs = req.recordMs ?? RECORD_MS_DEFAULT;
  const totalSteps = Math.round((recordMs * 1e-3) / r.dt);
  r.advance(totalSteps);
  return {
    samples: r.samples,
    maxRes: r.maxRes,
    steps: r.step,
    tEnd: r.t,
    v0: r.op.v,
    i0: r.op.state.ip[0],
  };
}

/** 阶跃激励：t ≥ 0 恒等于 Vsrc。 */
export function stepSource(vsrc: number): (t: number) => number {
  return () => vsrc;
}

/** 脉冲激励：0 ≤ t < width 时 Vsrc，其余为 0。 */
export function pulseSource(vsrc: number, widthS: number): (t: number) => number {
  return (t: number) => (t < widthS ? vsrc : 0);
}

/** 把逐帧步数预算转成推进器调用（UI 的 rAF 循环用）。 */
export function advanceByBudget(runner: Runner, acc: StepAccumulator): number {
  const budget = acc.nextFrame();
  runner.advance(budget.steps);
  return budget.steps;
}
