// integrate 层：梯形法单步推进（二阶，A 稳定）。
// 只负责「选步长并推进」；伴随模型系数在 model/devices.ts，求解在 model/mna.ts。
import type { StepOut } from '../model/mna';
import type { MnaContext, StepState } from '../model/mna';
import { solveStep } from '../model/mna';
import { assertPositiveStep } from '../model/devices';

export function trapStep(ctx: MnaContext, state: StepState, h: number, srcValue: number): StepOut {
  assertPositiveStep(h);
  return solveStep(ctx, state, h, 'trapezoidal', srcValue);
}
