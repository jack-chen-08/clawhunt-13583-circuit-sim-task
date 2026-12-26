// UI 辅助层：读数与导出的显示口径（标书 293 行 + 验收动作第一步的写法）。
// 口径：τ、V_ss、Mp 一律先 toPrecision(3)（3 位有效数字）再按量级选单位 ——
//       毫秒/微秒、伏/毫伏、毫安/微安，尾部补零保持列宽一致。
// 参考读数（C-REF，R=1 kΩ / C=1 µF / V=5 V）：
//   τ = 1.000 ms、V_ss = 5.000 V、63.2% 阈值 = 3.160 V、i(0) = 5.000 mA。
//   注：阈值取精确 1−1/e = 63.212%（3.1606 V），3 位有效数字后即 3.160 V，
//   与标书「63.2% 阈值 3.160 V」的记法一致；若改用粗糙的 0.632 会引入 0.03% 的 τ 系统偏差。

/** 保留 3 位有效数字（等价于 Number.prototype.toPrecision(3) 的数值化结果）。 */
export function sig3(v: number): number {
  if (!Number.isFinite(v) || v === 0) return v;
  const mag = Math.pow(10, 2 - Math.floor(Math.log10(Math.abs(v))));
  return Math.round(v * mag) / mag;
}

export function fmtTime(s: number): string {
  if (!Number.isFinite(s)) return '—';
  const ms = sig3(s * 1e3);
  // 0.1 ms 以上一律用毫秒显示（3 位有效数字补零到三位小数），更小的量级才降到微秒，
  // 这样 τ = 0.750 ms 不会被写成「750.0 µs」，同一栏两次读数单位不会来回跳。
  if (Math.abs(ms) >= 0.1) return `${ms.toFixed(3)} ms`;
  return `${sig3(s * 1e6).toFixed(1)} µs`;
}

export function fmtVolt(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 1e-9) return '0.000 V';
  if (Math.abs(v) >= 1) return `${sig3(v).toFixed(3)} V`;
  return `${sig3(v * 1e3).toFixed(1)} mV`;
}

export function fmtAmp(a: number): string {
  if (!Number.isFinite(a)) return '—';
  if (Math.abs(a) < 1e-12) return '0.000 A';
  if (Math.abs(a) >= 1e-3) return `${sig3(a * 1e3).toFixed(3)} mA`;
  return `${sig3(a * 1e6).toFixed(1)} µA`;
}

export function fmtPct(x: number): string {
  if (!Number.isFinite(x)) return '—';
  return `${sig3(x * 100).toFixed(2)} %`;
}

/** 相对误差列：四位小数的百分数（小量级改科学记数，不丢有效数字）。 */
export function fmtRel(e: number): string {
  if (!Number.isFinite(e)) return '—';
  if (e === 0) return '0.0000%';
  const pct = e * 100;
  if (pct >= 1e-4) return `${pct.toFixed(4)}%`;
  return `${pct.toExponential(2)}%`;
}

export function fmtOhm(r: number): string {
  if (r >= 1000) return `${(r / 1000).toFixed(r % 1000 === 0 ? 0 : 2)} kΩ`;
  return `${r.toFixed(0)} Ω`;
}

export function fmtMicro(c: number): string {
  return `${c.toFixed(1)} µF`;
}

export function fmtMilliH(l: number): string {
  return `${l.toFixed(0)} mH`;
}
