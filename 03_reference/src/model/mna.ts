// model 层：MNA 装配、一致化初值（t=0 直流工作点）与单步求解。
// 矩阵下标口径：0..nv-1 ↔ 节点 1..nv；下标 nv ↔ 独立电压源支路电流（a→b 为正）。
import type { Method, Netlist, Sample } from '../types';
import { capCompanion, indCompanion } from './devices';

export interface MnaContext {
  nl: Netlist;
  nv: number;
  dim: number;
  baseA: number[][];
  vsrcRow: number;
}

export interface StepState {
  /** 每个元件上一时刻的端电压（v_a − v_b） */
  vp: number[];
  /** 每个元件上一时刻的电流（a→b 为正） */
  ip: number[];
}

function stampG(A: number[][], a: number, b: number, g: number): void {
  if (a > 0) A[a - 1][a - 1] += g;
  if (b > 0) A[b - 1][b - 1] += g;
  if (a > 0 && b > 0) {
    A[a - 1][b - 1] -= g;
    A[b - 1][a - 1] -= g;
  }
}

function stampI(rhs: number[], a: number, b: number, ieq: number): void {
  if (a > 0) rhs[a - 1] += ieq;
  if (b > 0) rhs[b - 1] -= ieq;
}

/** 高斯消元（列主元），A 与 b 均被就地改写。 */
export function gaussSolve(A: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  for (let col = 0; col < n; col++) {
    let piv = col;
    let best = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(A[r][col]);
      if (v > best) {
        best = v;
        piv = r;
      }
    }
    if (best < 1e-300) throw new Error(`MNA 矩阵奇异：第 ${col + 1} 列主元为 0`);
    if (piv !== col) {
      const tA = A[col];
      A[col] = A[piv];
      A[piv] = tA;
      const tb = rhs[col];
      rhs[col] = rhs[piv];
      rhs[piv] = tb;
    }
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / A[col][col];
      if (f === 0) continue;
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      rhs[r] -= f * rhs[col];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = rhs[r];
    for (let c = r + 1; c < n; c++) s -= A[r][c] * x[c];
    x[r] = s / A[r][r];
  }
  return x;
}

/** 装配「与时间无关」的部分：R 电导 + 独立电压源支路。 */
export function assembleBase(nl: Netlist): MnaContext {
  const nv = nl.nodeCount;
  const dim = nv + 1;
  const baseA: number[][] = [];
  for (let i = 0; i < dim; i++) baseA.push(new Array<number>(dim).fill(0));
  let vsrcRow = -1;
  for (const e of nl.elements) {
    if (e.kind === 'R') {
      stampG(baseA, e.a, e.b, 1 / e.value);
    } else if (e.kind === 'vsrc') {
      if (vsrcRow >= 0) throw new Error('只支持单个独立电压源');
      vsrcRow = nv;
      baseA[nv][e.a - 1] = 1;
      if (e.b > 0) baseA[nv][e.b - 1] = -1;
      baseA[e.a - 1][nv] += 1;
      if (e.b > 0) baseA[e.b - 1][nv] -= 1;
    }
  }
  if (vsrcRow < 0) throw new Error('网表缺少独立电压源');
  return { nl, nv, dim, baseA, vsrcRow };
}

export interface OpPoint {
  v: number[];
  state: StepState;
}

/**
 * 一致化初值：t=0 的直流工作点。
 * 电容 → 0V 电压源（短路，支路电流留给态变量 i_prev），电感 → 开路（i=0，端电压取节点电位差）。
 */
export function initOperatingPoint(nl: Netlist, srcValue0: number): OpPoint {
  const caps = nl.elements.filter((e) => e.kind === 'C');
  const dim = nl.nodeCount + 1 + caps.length;
  const A: number[][] = [];
  for (let i = 0; i < dim; i++) A.push(new Array<number>(dim).fill(0));
  const rhs = new Array<number>(dim).fill(0);

  let vsrcRow = -1;
  for (const e of nl.elements) {
    if (e.kind === 'R') stampG(A, e.a, e.b, 1 / e.value);
    if (e.kind === 'L') continue; // 开路
    if (e.kind === 'vsrc') {
      vsrcRow = nl.nodeCount;
      A[vsrcRow][e.a - 1] = 1;
      if (e.b > 0) A[vsrcRow][e.b - 1] = -1;
      A[e.a - 1][vsrcRow] += 1;
      if (e.b > 0) A[e.b - 1][vsrcRow] -= 1;
      rhs[vsrcRow] = srcValue0;
    }
  }
  if (vsrcRow < 0) throw new Error('网表缺少独立电压源');
  caps.forEach((e, k) => {
    const row = nl.nodeCount + 1 + k;
    A[row][e.a - 1] = 1;
    if (e.b > 0) A[row][e.b - 1] = -1;
    A[e.a - 1][row] += 1;
    if (e.b > 0) A[e.b - 1][row] -= 1;
    rhs[row] = 0;
  });

  const x = gaussSolve(A, rhs);
  const v = new Array<number>(nl.nodeCount + 1).fill(0);
  for (let k = 1; k <= nl.nodeCount; k++) v[k] = x[k - 1];

  const vp = new Array<number>(nl.elements.length).fill(0);
  const ip = new Array<number>(nl.elements.length).fill(0);
  let k = 0;
  nl.elements.forEach((e, ei) => {
    const vab = v[e.a] - v[e.b];
    vp[ei] = vab;
    if (e.kind === 'R') ip[ei] = vab / e.value;
    else if (e.kind === 'C') {
      ip[ei] = x[nl.nodeCount + 1 + k];
      k += 1;
    } else if (e.kind === 'L') ip[ei] = 0;
    else ip[ei] = x[vsrcRow];
  });

  return { v, state: { vp, ip } };
}

export interface StepOut {
  v: number[];
  iR: number;
  iC: number;
  iL: number;
  iV: number;
  /** 节点 KCL 残差最大绝对值（A），由各支路电流回代求得 */
  res: number;
}

/** 推进一个步长：装配伴随模型 → 求解 → 回代支路电流 → 更新态变量。 */
export function solveStep(ctx: MnaContext, state: StepState, h: number, method: Method, srcValue: number): StepOut {
  const { nl, nv, dim, baseA, vsrcRow } = ctx;
  const A: number[][] = [];
  for (let i = 0; i < dim; i++) A.push(baseA[i].slice());
  const rhs = new Array<number>(dim).fill(0);
  rhs[vsrcRow] = srcValue;

  const geqs: number[] = new Array<number>(nl.elements.length).fill(0);
  const ieqs: number[] = new Array<number>(nl.elements.length).fill(0);

  for (let ei = 0; ei < nl.elements.length; ei++) {
    const e = nl.elements[ei];
    if (e.kind === 'C' || e.kind === 'L') {
      const c =
        e.kind === 'C'
          ? capCompanion(e.value, h, state.vp[ei], state.ip[ei], method)
          : indCompanion(e.value, h, state.vp[ei], state.ip[ei], method);
      geqs[ei] = c.geq;
      ieqs[ei] = c.ieq;
      stampG(A, e.a, e.b, c.geq);
      stampI(rhs, e.a, e.b, c.ieq);
    }
  }

  const x = gaussSolve(A, rhs);
  const v = new Array<number>(nv + 1).fill(0);
  for (let k = 1; k <= nv; k++) v[k] = x[k - 1];

  const cur: number[] = new Array<number>(nl.elements.length).fill(0);
  const out: StepOut = { v, iR: 0, iC: 0, iL: 0, iV: 0, res: 0 };
  for (let ei = 0; ei < nl.elements.length; ei++) {
    const e = nl.elements[ei];
    const vab = v[e.a] - v[e.b];
    let i: number;
    if (e.kind === 'R') i = vab / e.value;
    else if (e.kind === 'vsrc') i = x[vsrcRow];
    else i = geqs[ei] * vab - ieqs[ei];
    cur[ei] = i;
    state.vp[ei] = vab;
    state.ip[ei] = i;
    if (e.kind === 'R') out.iR = i;
    else if (e.kind === 'C') out.iC = i;
    else if (e.kind === 'L') out.iL = i;
    else out.iV = i;
  }

  let res = 0;
  for (let k = 1; k <= nv; k++) {
    let s = 0;
    for (let ei = 0; ei < nl.elements.length; ei++) {
      const e = nl.elements[ei];
      if (e.a === k) s += cur[ei];
      if (e.b === k) s -= cur[ei];
    }
    res = Math.max(res, Math.abs(s));
  }
  out.res = res;
  return out;
}

export function toSample(step: number, t: number, o: StepOut): Sample {
  return { step, t, v: o.v, iR: o.iR, iC: o.iC, iL: o.iL, iV: o.iV, res: o.res };
}
