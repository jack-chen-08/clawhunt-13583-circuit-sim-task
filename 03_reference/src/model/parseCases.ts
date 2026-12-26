// model 层：02_input/params/cases.csv 的读取与清洗（确定性规则，禁止静默猜测）。
// 清洗口径（与 docs/FIELD_DICTIONARY.md §清洗 一致）：
//   1. 空值：vsrc_v → solver.json defaults.vsrc_v；l_mh → 0；r_ohm / c_uf 不允许空。
//   2. 单位后缀：nF/pF/uF/µF/mF → 微法；Ω/kΩ/MΩ → 欧；uH/mH/H → 毫亨；mV/V → 伏。
//   3. 科学计数法（如 2e-1）：按浮点解析，计为「脏行」但不换算。
//   4. 无后缀的裸数：视作声明单位；换算后越界 → 抛错并打印行号，不做静默截断。
import type { CaseRow, SrcType, Topology } from '../types';

export interface Ranges {
  r_ohm: [number, number];
  l_mh: [number, number];
  c_uf: [number, number];
  vsrc_v: [number, number];
}

export const RANGES: Ranges = {
  r_ohm: [50, 5000],
  l_mh: [0, 500],
  c_uf: [0.05, 4.7],
  vsrc_v: [0.5, 24],
};

export const TOPOLOGIES: Topology[] = ['rc_charge', 'rl_start', 'rlc_step'];
export const SRC_TYPES: SrcType[] = ['step', 'pulse', 'pl'];
export const NODE_COUNT_OF: Record<Topology, number> = { rc_charge: 3, rl_start: 3, rlc_step: 4 };

export interface Defaults {
  r_ohm: number;
  c_uf: number;
  vsrc_v: number;
}

const UNIT_SCALE: Record<string, Record<string, number>> = {
  c_uf: { '': 1, pF: 1e-6, nF: 1e-3, uF: 1, 'µF': 1, 'μF': 1, mF: 1e3 },
  r_ohm: { '': 1, 'Ω': 1, ohm: 1, k: 1e3, 'kΩ': 1e3, kohm: 1e3, M: 1e6, 'MΩ': 1e6, Mohm: 1e6 },
  l_mh: { '': 1, uH: 1e-3, 'µH': 1e-3, mH: 1, H: 1e3 },
  vsrc_v: { '': 1, V: 1, mV: 1e-3 },
};

export class CleanError extends Error {
  line: number;
  caseId: string;
  field: string;
  constructor(line: number, caseId: string, field: string, msg: string) {
    super(`第 ${line} 行 ${caseId} 的 ${field}：${msg}`);
    this.line = line;
    this.caseId = caseId;
    this.field = field;
  }
}

export interface ParsedField {
  value: number;
  dirty: boolean;
  reason: string;
}

export function parseField(raw: string, field: keyof Ranges, defaults: Defaults, line: number, caseId: string): ParsedField {
  const text = (raw ?? '').trim();
  const lo = RANGES[field][0];
  const hi = RANGES[field][1];

  if (text === '') {
    if (field === 'vsrc_v') return { value: defaults.vsrc_v, dirty: true, reason: '留空取默认值' };
    if (field === 'l_mh') return { value: 0, dirty: true, reason: '留空按 0' };
    throw new CleanError(line, caseId, field, '留空且无默认值，拒绝静默猜测');
  }

  let value: number;
  let dirty = false;
  let reason = '';

  if (/^[+-]?(\d+\.?\d*|\.\d+)[eE][+-]?\d+$/.test(text)) {
    value = Number(text);
    dirty = true;
    reason = '科学计数法';
  } else {
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(.*)$/.exec(text);
    if (!m) throw new CleanError(line, caseId, field, `无法解析 "${text}"`);
    const num = Number(m[1]);
    const unit = m[2].trim();
    const table = UNIT_SCALE[field];
    if (!(unit in table)) {
      throw new CleanError(line, caseId, field, `未知单位 "${unit}"（"${text}"）`);
    }
    value = Number((num * table[unit]).toPrecision(12));
    if (unit !== '') {
      dirty = true;
      reason = `带单位后缀 "${unit}"`;
    }
  }

  if (!Number.isFinite(value)) throw new CleanError(line, caseId, field, `解析结果非有限值 "${text}"`);
  if (value < lo - 1e-12 || value > hi + 1e-12) {
    throw new CleanError(line, caseId, field, `${text} → ${value} 超出允许区间 [${lo}, ${hi}]`);
  }
  return { value, dirty, reason };
}

export interface ParsedCases {
  rows: CaseRow[];
  dirtyIds: string[];
  /** case_id → 在 cases.csv 中的 1 起始行号 */
  lineOf: Record<string, number>;
}

export function parseCasesCsv(text: string, defaults: Defaults): ParsedCases {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const header = (lines[0] ?? '').split(',').map((s) => s.trim());
  const want = ['case_id', 'topology', 'R_ohm', 'L_mh', 'C_uf', 'Vsrc_V', 'src_type', 'node_count', 'note'];
  if (header.slice(0, want.length).join(',') !== want.join(',')) {
    throw new Error(`cases.csv 表头不符：期望 ${want.join(',')}，实际 ${header.join(',')}`);
  }

  const rows: CaseRow[] = [];
  const dirtyIds: string[] = [];
  const lineOf: Record<string, number> = {};
  const seen = new Set<string>();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const lineNo = i + 1;
    const cols = line.split(',');
    if (cols.length < 9) throw new CleanError(lineNo, cols[0] ?? '?', 'row', `列数不足（${cols.length} < 9）`);
    const caseId = cols[0].trim();
    if (seen.has(caseId)) throw new CleanError(lineNo, caseId, 'case_id', '编号重复');
    seen.add(caseId);
    lineOf[caseId] = lineNo;

    const topology = cols[1].trim() as Topology;
    if (!TOPOLOGIES.includes(topology)) throw new CleanError(lineNo, caseId, 'topology', `未知拓扑 "${topology}"`);
    const srcType = cols[6].trim() as SrcType;
    if (!SRC_TYPES.includes(srcType)) throw new CleanError(lineNo, caseId, 'src_type', `未知激励类型 "${srcType}"`);

    const reasons: string[] = [];
    const r = parseField(cols[2], 'r_ohm', defaults, lineNo, caseId);
    const l = parseField(cols[3], 'l_mh', defaults, lineNo, caseId);
    const c = parseField(cols[4], 'c_uf', defaults, lineNo, caseId);
    const v = parseField(cols[5], 'vsrc_v', defaults, lineNo, caseId);
    for (const [nm, p] of [
      ['R_ohm', r],
      ['L_mh', l],
      ['C_uf', c],
      ['Vsrc_V', v],
    ] as [string, ParsedField][]) {
      if (p.dirty) reasons.push(`${nm}:${p.reason}`);
    }

    const nodeCount = Number(cols[7].trim());
    if (!Number.isInteger(nodeCount)) throw new CleanError(lineNo, caseId, 'node_count', `非整数 "${cols[7]}"`);
    if (nodeCount !== NODE_COUNT_OF[topology]) {
      throw new CleanError(lineNo, caseId, 'node_count', `拓扑 ${topology} 应为 ${NODE_COUNT_OF[topology]}，实际 ${nodeCount}`);
    }

    // 拓扑与元件一致性：rc_charge 要求 L=0 且 C>0；rl_start 要求 C=0 且 L>0；rlc_step 要求 L>0 且 C>0
    if (topology === 'rc_charge' && (l.value !== 0 || c.value <= 0)) {
      throw new CleanError(lineNo, caseId, 'topology', `rc_charge 要求 L=0 且 C>0（收到 L=${l.value}, C=${c.value}）`);
    }
    if (topology === 'rl_start' && l.value <= 0) {
      // rl_start 的 C 列不进网表（只保留读数），但 L 必须为正
      throw new CleanError(lineNo, caseId, 'topology', `rl_start 要求 L>0（收到 L=${l.value}）`);
    }
    if (topology === 'rlc_step' && (l.value <= 0 || c.value <= 0)) {
      throw new CleanError(lineNo, caseId, 'topology', `rlc_step 要求 L>0 且 C>0（收到 L=${l.value}, C=${c.value}）`);
    }

    const row: CaseRow = {
      case_id: caseId,
      topology,
      r_ohm: r.value,
      l_mh: l.value,
      c_uf: c.value,
      vsrc_v: v.value,
      src_type: srcType,
      node_count: nodeCount,
      note: cols.slice(8).join(',').trim(),
      dirty: reasons.join(' | '),
    };
    if (reasons.length > 0) dirtyIds.push(caseId);
    rows.push(row);
  }
  return { rows, dirtyIds, lineOf };
}

export interface SweepRow {
  row: number;
  r_ohm: number;
  c_uf: number;
  vsrc_v: number;
}

export function parseSweepCsv(text: string): SweepRow[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '');
  const header = lines[0].split(',').map((s) => s.trim());
  const want = ['r_ohm', 'c_uf', 'vsrc_v'];
  if (header.slice(0, want.length).join(',') !== want.join(',')) {
    throw new Error(`sweep.csv 表头不符：期望 ${want.join(',')}，实际 ${header.join(',')}`);
  }
  const out: SweepRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(',');
    out.push({
      row: i,
      r_ohm: Number(c[0]),
      c_uf: Number(c[1]),
      vsrc_v: Number(c[2]),
    });
  }
  return out;
}
