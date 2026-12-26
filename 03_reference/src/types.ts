// 层间共用的纯类型定义（无运行期代码）。
export type Topology = 'rc_charge' | 'rl_start' | 'rlc_step';
export type Method = 'trapezoidal' | 'be';
export type SrcType = 'step' | 'pulse' | 'pl';

/** 网表元件：vsrc a b 0（理想电压源，a 为高电位侧，b 恒为 0 地） */
export interface Element {
  kind: 'vsrc' | 'R' | 'L' | 'C';
  name: string;
  a: number;
  b: number;
  value: number;
}

export interface Netlist {
  topology: Topology;
  elements: Element[];
  nodeCount: number;
}

export interface Sample {
  step: number;
  t: number;
  /** 节点电压（索引 1..nodeCount，索引 0 恒 0） */
  v: number[];
  iR: number;
  iC: number;
  iL: number;
  /** 独立电压源支路电流（a→b 为正） */
  iV: number;
  /** 节点 KCL 残差最大绝对值（A） */
  res: number;
}

export interface CaseRow {
  case_id: string;
  topology: Topology;
  r_ohm: number;
  l_mh: number;
  c_uf: number;
  vsrc_v: number;
  src_type: SrcType;
  node_count: number;
  note: string;
  dirty: string;
}

export interface SolverConfig {
  dt_s: number;
  integrator: Method;
  node_method: string;
  dt_oracle_ratio: number;
  kcl_tol: number;
  tol_vs_analytic: number;
  tol_vs_oracle: number;
  tau_fit_tol: number;
  tau_threshold_ratio: number;
  order_expected: number;
  step_cap_per_frame: number;
  scale_ladder: number[];
  seed: number;
  fps_floor: number;
  step_ms_ceiling: number;
  defaults: { r_ohm: number; c_uf: number; vsrc_v: number };
}

export interface RlcPeak {
  zeta: number;
  wn: number;
  mp: number;
  tp: number;
  ve: number;
  wd: number;
}
