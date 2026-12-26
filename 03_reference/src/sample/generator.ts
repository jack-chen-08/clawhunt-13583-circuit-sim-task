// sample 层：激励生成器（与 02_input/scripts/gen_inputs.py 同一口径，xorshift32 + 固定种子）。
// 用途：F6「同种子两次一致、换种子结果不同」在浏览器里现算，不依赖写死的文件。
import type { StimulusSeries } from './stimulus';

export const STIM_FRAMES = 100;
export const STIM_DT_MS = 0.06;
export const STIM_VMAX = 6.0;
export const STIM_FRAME0_V = 0.0;

/** xorshift32：与生成端逐位一致（32 位无符号）。 */
export function xorshift32(x: number): number {
  let s = x >>> 0;
  s = (s ^ ((s << 13) >>> 0)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ ((s << 5) >>> 0)) >>> 0;
  return s >>> 0;
}

export function round4(v: number): number {
  return Math.round(v * 1e4) / 1e4;
}

/** 生成分段线性激励的 100 帧；frame 0 固定为 0（与 stimulus.csv 一致）。 */
export function generateStimulus(seed: number, frames = STIM_FRAMES, dtMs = STIM_DT_MS, vmax = STIM_VMAX): StimulusSeries {
  let x = seed >>> 0;
  const tMs: number[] = [];
  const vIn: number[] = [];
  const idx: number[] = [];
  for (let n = 0; n < frames; n++) {
    tMs.push(Math.round(n * dtMs * 1e6) / 1e6);
    if (n === 0) {
      vIn.push(STIM_FRAME0_V);
    } else {
      x = xorshift32(x);
      vIn.push(round4(vmax * (x / 4294967296)));
    }
    idx.push(n);
  }
  return { frames: idx, tMs, vIn, dtMs };
}

/** 序列化回 CSV 文本（表头与 stimulus.csv 一致），供「导出再读回」逐点比对。 */
export function serializeStimulusCsv(s: StimulusSeries): string {
  const lines = ['frame,t_ms,v_in_V'];
  for (let i = 0; i < s.frames.length; i++) {
    lines.push(`${s.frames[i]},${s.tMs[i].toFixed(2)},${s.vIn[i].toFixed(4)}`);
  }
  return lines.join('\n') + '\n';
}
