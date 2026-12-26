// integrate 层：后向欧拉单步推进（一阶，无振铃）。
// 唯一用途是「两种积分方法对照」：观测阶应降到 ~1，且阶跃首步不得出现过冲/振铃。
import type { StepOut } from '../model/mna';
import type { MnaContext, StepState } from '../model/mna';
import { solveStep } from '../model/mna';
import { assertPositiveStep } from '../model/devices';

export function beStep(ctx: MnaContext, state: StepState, h: number, srcValue: number): StepOut {
  assertPositiveStep(h);
  return solveStep(ctx, state, h, 'be', srcValue);
}
