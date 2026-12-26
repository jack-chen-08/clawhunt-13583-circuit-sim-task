// UI 辅助层：地址栏五参数（r、c、l、v、scale）的读写与校验。
// 口径：缺失 → 用默认值且不提示；解析失败或超量程 → 回默认并给出提示，不静默出错；
//       R ≤ 0 或（L = 0 且 C ≤ 0）→ 提示「时间常数无定义」，同时回默认以免白屏。
import type { UiState } from '../engine/engine';

export interface ParamSpec {
  min: number;
  max: number;
  def: number;
}

export const PARAM_RANGE: Record<'r' | 'c' | 'l' | 'v', ParamSpec> = {
  r: { min: 200, max: 2400, def: 1000 },
  c: { min: 0.1, max: 2.2, def: 1.0 },
  l: { min: 0, max: 200, def: 0 },
  v: { min: 1, max: 12, def: 5.0 },
};

export const SCALE_LADDER = [0.25, 0.5, 1, 2];

export interface UrlParseResult {
  patch: Partial<UiState>;
  notices: string[];
}

function num(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

export function parseUrlParams(search: string): UrlParseResult {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const patch: Partial<UiState> = {};
  const notices: string[] = [];

  const rRaw = q.get('r');
  const cRaw = q.get('c');
  const lRaw = q.get('l');
  const vRaw = q.get('v');
  const sRaw = q.get('scale');

  const r = num(rRaw);
  const c = num(cRaw);
  const l = num(lRaw);
  const v = num(vRaw);

  if (rRaw !== null) {
    if (r === null) notices.push(`参数 r=「${rRaw}」不是数字，已回默认 ${PARAM_RANGE.r.def} Ω`);
    else if (r <= 0) notices.push(`时间常数无定义：时间常数由 R·C 决定，R 必须大于 0（收到 r=${r}），已回默认 ${PARAM_RANGE.r.def} Ω`);
    else if (r < PARAM_RANGE.r.min || r > PARAM_RANGE.r.max) notices.push(`参数 r=${r} 超出滑块量程 ${PARAM_RANGE.r.min}–${PARAM_RANGE.r.max} Ω，已回默认 ${PARAM_RANGE.r.def} Ω`);
    else patch.r_ohm = r;
  }

  const lEff = l !== null && l >= 0 && l <= PARAM_RANGE.l.max && l !== null ? l : null;

  if (cRaw !== null) {
    if (c === null) notices.push(`参数 c=「${cRaw}」不是数字，已回默认 ${PARAM_RANGE.c.def} µF`);
    else if (c < 0) notices.push(`时间常数无定义：电容不能为负（收到 c=${c}），已回默认 ${PARAM_RANGE.c.def} µF`);
    else if (c === 0 && (lEff === null || lEff === 0)) notices.push('时间常数无定义：L = 0 时 C 必须大于 0（收到 c=0），已回默认 1 µF');
    else if (c > PARAM_RANGE.c.max) notices.push(`参数 c=${c} 超出滑块量程 ${PARAM_RANGE.c.min}–${PARAM_RANGE.c.max} µF，已回默认 ${PARAM_RANGE.c.def} µF`);
    else if (c > 0 && c < PARAM_RANGE.c.min) notices.push(`参数 c=${c} 超出滑块量程 ${PARAM_RANGE.c.min}–${PARAM_RANGE.c.max} µF，已回默认 ${PARAM_RANGE.c.def} µF`);
    else patch.c_uf = c;
  }

  if (lRaw !== null) {
    if (l === null) notices.push(`参数 l=「${lRaw}」不是数字，已回默认 0 mH`);
    else if (l < 0) notices.push(`时间常数无定义：电感不能为负（收到 l=${l}），已回默认 0 mH`);
    else if (l > PARAM_RANGE.l.max) notices.push(`参数 l=${l} 超出滑块量程 0–${PARAM_RANGE.l.max} mH，已回默认 0 mH`);
    else patch.l_mh = l;
  }

  if (vRaw !== null) {
    if (v === null) notices.push(`参数 v=「${vRaw}」不是数字，已回默认 ${PARAM_RANGE.v.def} V`);
    else if (v < PARAM_RANGE.v.min || v > PARAM_RANGE.v.max) notices.push(`参数 v=${v} 超出滑块量程 ${PARAM_RANGE.v.min}–${PARAM_RANGE.v.max} V，已回默认 ${PARAM_RANGE.v.def} V`);
    else patch.vsrc_v = v;
  }

  if (sRaw !== null) {
    const s = num(sRaw);
    if (s === null || !SCALE_LADDER.includes(s)) {
      notices.push(`参数 scale=「${sRaw}」不在缩放档位 ${SCALE_LADDER.join('／')}，已回默认 1×`);
    } else {
      patch.scale = s;
    }
  }

  // 组合矛盾：C=0 且 L=0（含只给了 c=0 且 l 缺省）已在上面拦住并回默认；兜底再查一次。
  const cPatch = patch.c_uf ?? PARAM_RANGE.c.def;
  const lPatch = patch.l_mh ?? 0;
  if (cPatch === 0 && lPatch === 0) {
    delete patch.c_uf;
    if (!notices.some((n) => n.includes('时间常数无定义'))) {
      notices.push('时间常数无定义：L = 0 时 C 必须大于 0，已回默认 1 µF');
    }
  }

  return { patch, notices };
}

/** 把当前状态写回地址栏（只写 r、c、l、v、scale 五个键，顺序固定）。 */
export function buildQuery(st: UiState): string {
  const q = new URLSearchParams();
  q.set('r', String(st.r_ohm));
  q.set('c', String(st.c_uf));
  q.set('l', String(st.l_mh));
  q.set('v', String(st.vsrc_v));
  q.set('scale', String(st.scale));
  return `?${q.toString()}`;
}

/** 两条读回序列的逐点比对（激励 / 采样）。 */
export interface RoundTripResult {
  stimulus: { n: number; matched: number; ok: boolean };
  samples: { n: number; matched: number; ok: boolean };
}
