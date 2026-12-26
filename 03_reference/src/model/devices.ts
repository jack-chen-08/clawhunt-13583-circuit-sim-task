// model 层：R／L／C 伴随模型（梯形法与后向欧拉各一套系数）。
// 支路方程统一写成  i(a→b) = geq·(v_a − v_b) − ieq
//   电容  trapezoidal : geq = 2C/h,  ieq = geq·v_prev + i_prev
//   电容  be          : geq = C/h,   ieq = geq·v_prev
//   电感  trapezoidal : geq = h/2L,  ieq = −(i_prev + geq·v_prev)
//   电感  be          : geq = h/L,   ieq = −i_prev
import type { Method } from '../types';

export interface Companion {
  geq: number;
  ieq: number;
}

export function capCompanion(cF: number, h: number, vPrev: number, iPrev: number, method: Method): Companion {
  if (method === 'trapezoidal') {
    const geq = (2 * cF) / h;
    return { geq, ieq: geq * vPrev + iPrev };
  }
  const geq = cF / h;
  return { geq, ieq: geq * vPrev };
}

export function indCompanion(lH: number, h: number, vPrev: number, iPrev: number, method: Method): Companion {
  if (method === 'trapezoidal') {
    const geq = h / (2 * lH);
    return { geq, ieq: -(iPrev + geq * vPrev) };
  }
  const geq = h / lH;
  return { geq, ieq: -iPrev };
}

/** 阶梯/收敛阶实验用的步长队列辅助：h 必须为正。 */
export function assertPositiveStep(h: number): void {
  if (!(h > 0) || !Number.isFinite(h)) throw new Error(`步长必须为正有限值：h=${h}`);
}
