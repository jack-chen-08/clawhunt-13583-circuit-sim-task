// UI 辅助层：CSV 导出与「导出再读回」逐点校验。
// 口径（标书 138 行 / 337 行）：误差表六列列序固定 —— 电阻、电容、电感、闭式时间常数、拟合时间常数、相对误差；
//   12 行、行数与页面显示一致；行尾 LF；UTF-8 无 BOM。
// 采样序列用 String(x) 序列化（IEEE 双精度最短往返表示），读回后可以逐位相等。
import type { ErrRow, SimSnapshot } from '../engine/engine';
import { fmtRel } from './format';
import { parseStimulusCsv, type StimulusSeries } from '../sample/stimulus';
import { serializeStimulusCsv } from '../sample/generator';
import type { RoundTripResult } from './params';

export const ERROR_TABLE_HEADER = ['电阻(Ω)', '电容(µF)', '电感(mH)', '闭式时间常数(ms)', '拟合时间常数(ms)', '相对误差'];

export const SAMPLE_CSV_HEADER = ['t_s', 'v_probe_v', 'v_exact_v', 'i_r_a', 'i_c_a', 'i_l_a', 'kcl_res_a'];

/** 页面表格与 CSV 共用同一套单元格文本，保证「行值与页面一致」不是靠两处各写一遍。 */
export function errorRowCells(row: ErrRow): string[] {
  return [
    String(row.r_ohm),
    row.c_uf.toFixed(1),
    '0',
    (row.tauClosed * 1e3).toFixed(4),
    (row.tauFit * 1e3).toFixed(4),
    fmtRel(row.relErr),
  ];
}

export function buildErrorCsv(rows: ErrRow[]): string {
  const lines = [ERROR_TABLE_HEADER.join(',')];
  for (const r of rows) lines.push(errorRowCells(r).join(','));
  return lines.join('\n') + '\n';
}

export interface SampleCsvRow {
  t_s: number;
  v_probe_v: number;
  v_exact_v: number;
  i_r_a: number;
  i_c_a: number;
  i_l_a: number;
  kcl_res_a: number;
}

export function buildSampleCsv(rows: SampleCsvRow[]): string {
  const lines = [SAMPLE_CSV_HEADER.join(',')];
  for (const r of rows) {
    lines.push(
      [r.t_s, r.v_probe_v, r.v_exact_v, r.i_r_a, r.i_c_a, r.i_l_a, r.kcl_res_a].map((x) => String(x)).join(','),
    );
  }
  return lines.join('\n') + '\n';
}

export function parseSampleCsv(text: string): { rows: SampleCsvRow[]; header: string[] } {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '');
  const header = lines[0].split(',');
  if (header.join(',') !== SAMPLE_CSV_HEADER.join(',')) {
    throw new Error(`采样 CSV 表头不符：${header.join(',')}`);
  }
  const rows: SampleCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(',');
    if (c.length !== 7) throw new Error(`采样 CSV 第 ${i + 1} 行列数不是 7`);
    rows.push({
      t_s: Number(c[0]),
      v_probe_v: Number(c[1]),
      v_exact_v: Number(c[2]),
      i_r_a: Number(c[3]),
      i_c_a: Number(c[4]),
      i_l_a: Number(c[5]),
      kcl_res_a: Number(c[6]),
    });
  }
  return { rows, header };
}

/** 导出再读回：激励序列与采样序列双双逐点比对（Object.is 逐位相等）。 */
export function roundTripCheck(snap: SimSnapshot, sampleRows: SampleCsvRow[], stimulus: StimulusSeries): RoundTripResult {
  // 激励
  const stimText = serializeStimulusCsv(stimulus);
  const stimBack = parseStimulusCsv(stimText);
  let stimMatched = 0;
  const nStim = stimulus.vIn.length;
  if (stimBack.vIn.length === nStim) {
    for (let i = 0; i < nStim; i++) {
      if (Object.is(stimBack.vIn[i], stimulus.vIn[i]) && Object.is(stimBack.tMs[i], stimulus.tMs[i])) stimMatched += 1;
    }
  }

  // 采样
  const text = buildSampleCsv(sampleRows);
  const { rows: back } = parseSampleCsv(text);
  let smpMatched = 0;
  const nSmp = sampleRows.length;
  if (back.length === nSmp) {
    for (let i = 0; i < nSmp; i++) {
      const a = sampleRows[i];
      const b = back[i];
      const eq =
        Object.is(a.t_s, b.t_s) &&
        Object.is(a.v_probe_v, b.v_probe_v) &&
        Object.is(a.v_exact_v, b.v_exact_v) &&
        Object.is(a.i_r_a, b.i_r_a) &&
        Object.is(a.i_c_a, b.i_c_a) &&
        Object.is(a.i_l_a, b.i_l_a) &&
        Object.is(a.kcl_res_a, b.kcl_res_a);
      if (eq) smpMatched += 1;
    }
  }

  return {
    stimulus: { n: nStim, matched: stimMatched, ok: stimMatched === nStim && nStim > 0 },
    samples: { n: nSmp, matched: smpMatched, ok: smpMatched === nSmp && nSmp > 0 },
  };
}
