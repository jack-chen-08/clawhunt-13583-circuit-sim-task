// model 层：网表装配（支路 R／L／C／vsrc 与拓扑节点编号）。
// 节点编号口径（题包 02_input/params/cases.csv 的 node_count 字段与之对应）：
//   rc_charge  : 1=Vsrc(A 端)  2=通用 RC 节点            node_count=2
//   rl_start   : 1=Vsrc(A 端)  2=通用 RL 节点            node_count=2
//   rlc_step   : 1=Vsrc(A 端)  2=R–L 中间节点  3=电容上端  node_count=3
import type { Element, Netlist, Topology } from '../types';

export const NODE_COUNT: Record<Topology, number> = {
  rc_charge: 2,
  rl_start: 2,
  rlc_step: 3,
};

/** 探针节点 = 观测波形所用的节点编号。 */
export function probeNode(topology: Topology): number {
  return topology === 'rlc_step' ? 3 : 2;
}

export interface NetlistParams {
  topology: Topology;
  r_ohm: number;
  c_uf: number;
  l_mh: number;
  vsrc_v: number;
}

export function buildNetlist(p: NetlistParams): Netlist {
  if (!(p.r_ohm > 0)) throw new Error(`电阻必须为正：r_ohm=${p.r_ohm}`);
  const elements: Element[] = [];
  elements.push({ kind: 'vsrc', name: 'V1', a: 1, b: 0, value: p.vsrc_v });

  if (p.topology === 'rc_charge') {
    if (!(p.c_uf > 0)) throw new Error(`RC 工况要求 c_uf > 0，收到 ${p.c_uf}`);
    elements.push({ kind: 'R', name: 'R1', a: 2, b: 1, value: p.r_ohm });
    elements.push({ kind: 'C', name: 'C1', a: 2, b: 0, value: p.c_uf * 1e-6 });
  } else if (p.topology === 'rl_start') {
    if (!(p.l_mh > 0)) throw new Error(`RL 工况要求 l_mh > 0，收到 ${p.l_mh}`);
    elements.push({ kind: 'R', name: 'R1', a: 2, b: 1, value: p.r_ohm });
    elements.push({ kind: 'L', name: 'L1', a: 2, b: 0, value: p.l_mh * 1e-3 });
  } else {
    if (!(p.l_mh > 0) || !(p.c_uf > 0)) throw new Error(`RLC 工况要求 l_mh>0 且 c_uf>0，收到 l=${p.l_mh} c=${p.c_uf}`);
    elements.push({ kind: 'R', name: 'R1', a: 2, b: 1, value: p.r_ohm });
    elements.push({ kind: 'L', name: 'L1', a: 3, b: 2, value: p.l_mh * 1e-3 });
    elements.push({ kind: 'C', name: 'C1', a: 3, b: 0, value: p.c_uf * 1e-6 });
  }

  return { topology: p.topology, elements, nodeCount: NODE_COUNT[p.topology] };
}

/** 网表自检：节点编号不越界、node_count（含地节点编号个数 = 非地节点数 + 1）与拓扑一致、无并联重复元件。 */
export function checkNetlist(nl: Netlist, declaredNodeCount?: number): void {
  const nv = nl.nodeCount;
  if (declaredNodeCount !== undefined && declaredNodeCount !== nv + 1) {
    throw new Error(`node_count 不符：素材声明 ${declaredNodeCount}，拓扑 ${nl.topology} 应为 ${nv + 1}（含地节点）`);
  }
  const seen = new Set<string>();
  let nvsrc = 0;
  for (const e of nl.elements) {
    if (e.a < 0 || e.a > nv || e.b < 0 || e.b > nv) throw new Error(`元件 ${e.name} 节点越界：${e.a}-${e.b}`);
    if (e.a === e.b) throw new Error(`元件 ${e.name} 两端同节点：${e.a}`);
    if (e.kind === 'vsrc') nvsrc += 1;
    const key = `${e.kind}:${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}`;
    if (seen.has(key)) throw new Error(`元件重复：${e.name} 与已有元件同路同节点`);
    seen.add(key);
  }
  if (nvsrc !== 1) throw new Error(`需要且仅需要一个独立电压源，收到 ${nvsrc} 个`);
}
