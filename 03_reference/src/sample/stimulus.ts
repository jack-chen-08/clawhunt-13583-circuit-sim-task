// sample 层：激励序列（02_input/params/stimulus.csv 的 100 帧分段线性源）。
// 口径：frame 0..99，t 0..5.94 ms，步进 0.06 ms，种子 20261224（生成端 xorshift32）。
// 分段线性：帧间线性插值；超出末帧按末帧值保持（不外推）。
export interface StimulusSeries {
  frames: number[];
  tMs: number[];
  vIn: number[];
  dtMs: number;
}

export function parseStimulusCsv(text: string): StimulusSeries {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '');
  const header = lines[0].split(',').map((s) => s.trim());
  if (header.join(',') !== 'frame,t_ms,v_in_V') {
    throw new Error(`stimulus.csv 表头不符：期望 frame,t_ms,v_in_V，实际 ${header.join(',')}`);
  }
  const frames: number[] = [];
  const tMs: number[] = [];
  const vIn: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(',');
    frames.push(Number(c[0]));
    tMs.push(Number(c[1]));
    vIn.push(Number(c[2]));
  }
  if (frames.length < 2) throw new Error('stimulus.csv 帧数不足');
  return { frames, tMs, vIn, dtMs: tMs[1] - tMs[0] };
}

/** 分段线性取值（输入 t 单位：秒）。 */
export function stimulusValueAt(s: StimulusSeries, tSec: number): number {
  const tMs = tSec * 1e3;
  const n = s.tMs.length;
  if (tMs <= s.tMs[0]) return s.vIn[0];
  if (tMs >= s.tMs[n - 1]) return s.vIn[n - 1];
  const dt = s.dtMs;
  const idx = Math.min(n - 2, Math.floor((tMs - s.tMs[0]) / dt));
  const t0 = s.tMs[idx];
  const frac = (tMs - t0) / (s.tMs[idx + 1] - t0);
  return s.vIn[idx] + frac * (s.vIn[idx + 1] - s.vIn[idx]);
}

export function stimulusSource(s: StimulusSeries): (t: number) => number {
  return (t: number) => stimulusValueAt(s, t);
}
