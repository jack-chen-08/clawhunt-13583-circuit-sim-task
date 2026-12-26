// integrate 层：步长累加器（时间缩放只改每帧步数，绝不改 dt）。
// 规则：
//   每帧名义步数 = scale × BASE_STEPS_PER_FRAME（1× 时 4 步；四档 0.25/0.5/1/2 → 1/2/4/8 步）
//   小数余量 rem 跨帧保留（余量不丢）；整数步数超过 step_cap_per_frame 时截断并把溢出计入 dropped。
export const BASE_STEPS_PER_FRAME = 4;

export interface FrameBudget {
  /** 本帧实际推进的整步数 */
  steps: number;
  /** 截断前本应推进的整步数 */
  wanted: number;
  /** 跨帧保留的小数余量（推进后） */
  rem: number;
  /** 因 step_cap 被丢弃的整步数 */
  dropped: number;
}

export class StepAccumulator {
  scale: number;
  cap: number;
  base: number;
  rem = 0;
  totalSteps = 0;
  totalDropped = 0;

  constructor(scale = 1, cap = 8, base = BASE_STEPS_PER_FRAME) {
    if (!(scale > 0)) throw new Error(`时间缩放必须为正：${scale}`);
    if (!Number.isInteger(cap) || cap < 1) throw new Error(`step_cap_per_frame 必须为正整数：${cap}`);
    this.scale = scale;
    this.cap = cap;
    this.base = base;
  }

  setScale(scale: number): void {
    if (!(scale > 0)) throw new Error(`时间缩放必须为正：${scale}`);
    this.scale = scale; // 只改每帧步数；dt 在上层固定，不随此处变化
  }

  reset(): void {
    this.rem = 0;
    this.totalSteps = 0;
    this.totalDropped = 0;
  }

  /** 推进一帧，返回本帧的步数预算。 */
  nextFrame(): FrameBudget {
    const total = this.rem + this.scale * this.base;
    const wanted = Math.floor(total);
    const frac = total - wanted;
    const steps = Math.min(wanted, this.cap);
    const dropped = wanted - steps;
    this.rem = frac;
    this.totalSteps += steps;
    this.totalDropped += dropped;
    return { steps, wanted, rem: this.rem, dropped };
  }
}

/** 纯函数版（便于单元测试与 rubric 复算）：不保留对象状态，只返回本帧结果。 */
export function accumulateOneFrame(rem: number, scale: number, cap: number, base = BASE_STEPS_PER_FRAME): FrameBudget {
  const total = rem + scale * base;
  const wanted = Math.floor(total);
  const frac = total - wanted;
  const steps = Math.min(wanted, cap);
  return { steps, wanted, rem: frac, dropped: wanted - steps };
}
