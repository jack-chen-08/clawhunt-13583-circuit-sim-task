// sample 层：τ 拟合（63.2% 阈值穿越）。
// 口径：① 取首个满足 v(t_i) ≥ ratio·Vss 的采样点，锁定穿越区间 (t_{i-1}, t_i)；
//      ② 在区间上做线性插值得到一阶近似（deg 1）；
//      ③ 二阶：过相邻三点作抛物线求根（deg 2）；
//      ④ 三阶（首选）：一阶 RC 的解析反演 —— τ = Δt / ln((Vss−v0)/(Vss−v1))（deg 3）。
//      ⑤ tau_fit 是**插值/拟合**得到的时刻 —— 既不是最近步点，也不是任何采样点本身。
// 为什么必须有 ④：采样间距 0.06 ms，当 τ 小到 0.15 ms（R=150 Ω）时 h/τ = 0.4，
//   线性插值残差 ~2%，三点二次插值也只到 4.7e-3（实测 R=150 行 0.4667%），过不了 tau_fit_tol=1e-3；
//   解析反演在同样采样下把误差压到 1e-5 量级（梯形法的 O(dt²) 离散误差是唯一下限）。
// 另附「最近步点」对照口径 nearestStepTau，仅用于证伪与误差对照，不参与正判。
import type { Sample } from '../types';
import { TAU_RATIO } from '../model/analytic';

export interface TauFit {
  found: boolean;
  tau: number;
  threshold: number;
  /** 穿越区间下端点（步号） */
  stepLow: number;
  stepHigh: number;
  vLow: number;
  vHigh: number;
  /** 区间内插值比例 0..1（一阶近似） */
  frac: number;
  /** 最终 tau 的求解阶数：1 = 线性，2 = 三点二次细化，3 = 对数域两点解析反演 */
  deg: number;
}

/**
 * 一阶 RC 的对数域两点反演：v(t) = Vss·(1 − e^{−t/τ}) 消去 Vss 与幅值后
 *   τ = (t1 − t0) / ln((Vss − v0)/(Vss − v1))
 * 两点越靠近阈值、越远离 0 越好；两端都必须严格小于 Vss（否则取对数发散）。
 */
export function logTwoPointTau(t0: number, v0: number, t1: number, v1: number, vss: number): number | null {
  const a = vss - v0;
  const b = vss - v1;
  if (!(a > 0) || !(b > 0) || !(t1 > t0)) return null;
  const lr = Math.log(a / b);
  if (!(lr > 0) || !Number.isFinite(lr)) return null;
  const tau = (t1 - t0) / lr;
  return Number.isFinite(tau) && tau > 0 ? tau : null;
}

export function thresholdVoltage(vss: number, ratio: number = TAU_RATIO): number {
  return ratio * vss;
}

/**
 * 三点二次插值求根：过 (x0,y0)、(x1,y1)、(x2,y2) 作抛物线，解 p(u) = thr，
 * 取距 hint 最近且在 [x0, x2] 内的根。无有效根时返回 null。
 */
export function quadRoot(xs: number[], ys: number[], thr: number, hint: number): number | null {
  const [x0, x1, x2] = xs;
  const [y0, y1, y2] = ys;
  const d01 = (y1 - y0) / (x1 - x0);
  const d12 = (y2 - y1) / (x2 - x1);
  const d012 = (d12 - d01) / (x2 - x0);
  const A = d012;
  const B = d01 + d012 * (x0 - x1);
  const C = y0 - thr;
  const lo = Math.min(x0, x2);
  const hi = Math.max(x0, x2);
  const pick = (u: number): number | null => {
    const x = x0 + u;
    if (!Number.isFinite(x) || x < lo - 1e-12 || x > hi + 1e-12) return null;
    return x;
  };
  if (Math.abs(A) < 1e-30) {
    if (Math.abs(B) < 1e-30) return null;
    return pick(-C / B);
  }
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const r1 = pick((-B - sq) / (2 * A));
  const r2 = pick((-B + sq) / (2 * A));
  if (r1 === null && r2 === null) return null;
  if (r1 === null) return r2;
  if (r2 === null) return r1;
  return Math.abs(r1 - hint) <= Math.abs(r2 - hint) ? r1 : r2;
}

export function fitTau(samples: Sample[], probe: number, vss: number, ratio: number = TAU_RATIO): TauFit {
  const thr = thresholdVoltage(vss, ratio);
  for (let i = 1; i < samples.length; i++) {
    const v0 = samples[i - 1].v[probe];
    const v1 = samples[i].v[probe];
    if (v1 >= thr && v0 < thr) {
      const span = v1 - v0;
      const frac = span === 0 ? 0 : (thr - v0) / span;
      const t0 = samples[i - 1].t;
      const t1 = samples[i].t;
      const tLin = t0 + frac * (t1 - t0);

      let tau = tLin;
      let deg = 1;
      // 三阶首选：对数域两点解析反演（用区间端点 (i-1, i)）。要求 vss 严格大于两端电压、
      // 且反演结果落在区间的合理邻域内（防数值退化时把 τ 甩飞）。
      const invert = logTwoPointTau(t0, v0, t1, v1, vss);
      if (invert !== null && invert > 0 && Math.abs(invert - tLin) <= (t1 - t0) * 3) {
        tau = invert;
        deg = 3;
      } else {
        // 二阶兜底：三点二次细化，优先用 (i-2, i-1, i)，i-2 越界时退到 (i-1, i, i+1)
        let a = i - 2;
        let c = i;
        if (a < 0) {
          a = i - 1;
          c = i + 1;
        }
        if (c < samples.length) {
          const xs = [samples[a].t, samples[i - 1].t, samples[c].t];
          const ys = [samples[a].v[probe], samples[i - 1].v[probe], samples[c].v[probe]];
          const root = quadRoot(xs, ys, thr, tLin);
          if (root !== null && Math.abs(root - tLin) <= (t1 - t0) * 1.5) {
            tau = root;
            deg = 2;
          }
        }
      }
      return {
        found: true,
        tau,
        threshold: thr,
        stepLow: samples[i - 1].step,
        stepHigh: samples[i].step,
        vLow: v0,
        vHigh: v1,
        frac,
        deg,
      };
    }
  }
  return {
    found: false,
    tau: NaN,
    threshold: thr,
    stepLow: -1,
    stepHigh: -1,
    vLow: NaN,
    vHigh: NaN,
    frac: NaN,
    deg: 0,
  };
}

/** 最近步点口径（反例对照）：不插值，直接取离阈值更近的那个采样点时刻。 */
export function nearestStepTau(samples: Sample[], probe: number, vss: number, ratio: number = TAU_RATIO): number {
  const thr = thresholdVoltage(vss, ratio);
  let best = NaN;
  let bestGap = Infinity;
  for (const s of samples) {
    const gap = Math.abs(s.v[probe] - thr);
    if (gap < bestGap) {
      bestGap = gap;
      best = s.t;
    }
  }
  return best;
}

export function relErr(a: number, b: number): number {
  return Math.abs(a - b) / Math.abs(b);
}
