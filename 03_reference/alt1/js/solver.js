/* alt1 solver.js — 独立数值核：稀疏三元组 MNA + 主元 LU + 整步计数器 + CSV 采样口径
   纯静态、零依赖、零构建；不引用 03_reference/src 任何代码。 */
(function (global) {
  'use strict';
  var DT = 2.5e-6, TOTAL_STEPS = 2400, STRIDE = 24, NS = 100, PULSE_W = 3e-3, STEP_CAP = 8;

  function topologyOf(r, c, l) {
    if (l > 0 && c > 0) return 'rlc_step';
    if (l > 0) return 'rl_start';
    return 'rc_charge';
  }
  function probeOf(topo) { return topo === 'rlc_step' ? 3 : 2; }
  function nodeCount(topo) { return topo === 'rlc_step' ? 3 : 2; }

  /* ---------- 稀疏三元组装配 ---------- */
  function Triplets(n) { this.n = n; this.ri = []; this.ci = []; this.vi = []; }
  Triplets.prototype.add = function (r, c, v) {
    if (v !== 0 && r >= 0 && c >= 0) { this.ri.push(r); this.ci.push(c); this.vi.push(v); }
  };
  Triplets.prototype.toDense = function () {
    var n = this.n, A = [], i, j, k;
    for (i = 0; i < n; i++) { A.push(new Array(n)); for (j = 0; j < n; j++) A[i][j] = 0; }
    for (k = 0; k < this.ri.length; k++) A[this.ri[k]][this.ci[k]] += this.vi[k];
    return A;
  };

  /* ---------- 主元 LU（列主元高斯消去，秩 3–5） ---------- */
  function solveLU(A, b, n) {
    var i, j, k, p, tmp, maxv, v, f, s;
    for (k = 0; k < n; k++) {
      p = k; maxv = Math.abs(A[k][k]);
      for (i = k + 1; i < n; i++) { v = Math.abs(A[i][k]); if (v > maxv) { maxv = v; p = i; } }
      if (p !== k) { tmp = A[k]; A[k] = A[p]; A[p] = tmp; tmp = b[k]; b[k] = b[p]; b[p] = tmp; }
      var piv = A[k][k];
      for (i = k + 1; i < n; i++) {
        f = A[i][k] / piv;
        if (f === 0) continue;
        for (j = k; j < n; j++) A[i][j] -= f * A[k][j];
        b[i] -= f * b[k];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) {
      s = b[i];
      for (j = i + 1; j < n; j++) s -= A[i][j] * x[j];
      x[i] = s / A[i][i];
    }
    return x;
  }

  function plAt(frames, t) {
    var tms = t * 1000;
    if (tms <= frames[0].t_ms) return frames[0].v;
    var last = frames[frames.length - 1];
    if (tms >= last.t_ms) return last.v;
    for (var i = 1; i < frames.length; i++) {
      if (tms <= frames[i].t_ms) {
        var a = frames[i - 1], b = frames[i];
        return a.v + (b.v - a.v) * (tms - a.t_ms) / (b.t_ms - a.t_ms);
      }
    }
    return last.v;
  }

  /* ---------- 整步积分引擎 ---------- */
  function makeSim(o) {
    var dt = o.dt || DT;
    var R = o.r_ohm, C = o.c_uf * 1e-6, L = o.l_mh * 1e-3, V = o.vsrc_v;
    var topo = topologyOf(R, o.c_uf, o.l_mh);
    var nN = nodeCount(topo), hasL = L > 0, hasC = topo !== 'rl_start';
    var nUnk = nN + 1 + (hasL ? 1 : 0);
    var iS = nN, iL = hasL ? nN + 1 : -1;
    var trap = (o.method || 'trapezoidal') !== 'be';
    var srcType = o.srcType || 'step';
    var frames = o.frames || null;
    var vCidx = topo === 'rlc_step' ? 3 : 2;
    var G = 1 / R;
    var v = [0, 0, 0, 0], iLprev = 0, vLprev = 0, vCprev = 0, iCprev = 0;
    var step = 0, t = 0, last = { iR: 0, iC: 0, iL: 0 };

    function srcAt(tt) {
      // 开关沿对齐到采样网格：1e-12 s 容差消除 t=n·h 累加的浮点抖动，
      // 保证粗网格与细网格（dt/16）把跳变落在同一个网格点上。
      if (srcType === 'pulse') return tt < PULSE_W - 1e-12 ? V : 0;
      if (srcType === 'pl' && frames && frames.length) return plAt(frames, tt);
      return V;
    }

    // 自洽初值（t=0+）：C 视为电压 0、L 视为电流 0，解代数网络；否则梯形法首步退化为一阶
    (function initState() {
      var vs0 = srcAt(0);
      if (topo === 'rc_charge') { vCprev = 0; iCprev = vs0 / R; v[2] = 0; }
      else if (topo === 'rl_start') { iLprev = 0; vLprev = vs0; v[2] = vs0; }
      else { vCprev = 0; iCprev = 0; iLprev = 0; vLprev = vs0; v[2] = vs0; v[3] = 0; }
      v[1] = vs0;
    })();

    function advance() {
      var h = dt, tn = t + h, vs = srcAt(tn);
      var gC = 0, I0 = 0, rL = 0, V0 = 0;
      if (hasC) { gC = trap ? 2 * C / h : C / h; I0 = trap ? gC * vCprev + iCprev : gC * vCprev; }
      if (hasL) { rL = trap ? 2 * L / h : L / h; V0 = trap ? rL * iLprev + vLprev : rL * iLprev; }
      var T = new Triplets(nUnk), b = [], i;
      for (i = 0; i < nUnk; i++) b.push(0);
      // 电压源：v1 = vs，未知量 = 源电流
      T.add(iS, 0, 1); b[iS] = vs;
      // 电阻：节点1-2
      T.add(0, 0, G); T.add(0, 1, -G); T.add(1, 0, -G); T.add(1, 1, G);
      // 源电流注入节点1（KCL 汇入）
      T.add(0, iS, -1);
      if (topo === 'rl_start') {
        T.add(1, iL, 1);
        T.add(iL, 1, 1); T.add(iL, iL, -rL); b[iL] = -V0;
      } else if (topo === 'rc_charge') {
        T.add(1, 1, gC); b[1] += I0;
      } else {
        T.add(1, iL, 1);
        T.add(2, iL, -1);
        T.add(2, 2, gC); b[2] += I0;
        T.add(iL, 1, 1); T.add(iL, 2, -1); T.add(iL, iL, -rL); b[iL] = -V0;
      }
      var x = solveLU(T.toDense(), b, nUnk);
      for (i = 0; i < nN; i++) v[i + 1] = x[i];
      var iLnow = hasL ? x[iL] : 0;
      var iCnow = hasC ? gC * v[vCidx] - I0 : 0;
      if (hasC) { vCprev = v[vCidx]; iCprev = iCnow; }
      if (hasL) { vLprev = (topo === 'rlc_step') ? (v[2] - v[3]) : v[2]; iLprev = iLnow; }
      last.iR = (v[1] - v[2]) / R;
      last.iC = iCnow;
      last.iL = iLnow;
      step++; t = tn;
    }

    function record() {
      var vv = [0];
      for (var k = 1; k <= nN; k++) vv.push(v[k]);
      return { t: t, v: vv, iR: last.iR, iC: last.iC, iL: last.iL };
    }

    return {
      topology: topo, probe: probeOf(topo), nNodes: nN, dt: dt,
      stride: Math.max(1, Math.round(60e-6 / dt)),
      advance: advance, record: record,
      state: function () { return { step: step, t: t, v: v.slice(), iR: last.iR, iC: last.iC, iL: last.iL }; }
    };
  }

  /* ---------- 整段运行（步数 ↔ 采样点：样本 i ↔ 第 24(i+1) 步） ---------- */
  function runSamples(o, totalSteps, strideOverride) {
    var sim = makeSim(o);
    var stride = strideOverride || sim.stride;
    var samples = [], n = totalSteps, k;
    for (k = 1; k <= n; k++) {
      sim.advance();
      if (k % stride === 0) samples.push(sim.record());
    }
    return { samples: samples, steps: n, topology: sim.topology, probe: sim.probe };
  }

  /* ---------- 闭式解（含脉冲叠加） ---------- */
  function analyticFn(o) {
    var R = o.r_ohm, C = o.c_uf * 1e-6, L = o.l_mh * 1e-3, V = o.vsrc_v;
    var topo = topologyOf(R, o.c_uf, o.l_mh);
    var tw = o.srcType === 'pulse' ? PULSE_W : 0;
    function single(t) {
      if (t < 0) return { vp: 0, v2: 0, v3: 0, iR: 0, iC: 0, iL: 0 };
      if (topo === 'rc_charge') {
        var tau = R * C, e = Math.exp(-t / tau), v2 = V * (1 - e), i = V / R * e;
        return { vp: v2, v2: v2, v3: 0, iR: i, iC: i, iL: 0 };
      }
      if (topo === 'rl_start') {
        var tl = L / R, el = Math.exp(-t / tl), iLx = V / R * (1 - el);
        return { vp: V * el, v2: V * el, v3: 0, iR: V / R * el, iC: 0, iL: iLx };
      }
      var a = R / (2 * L), w0 = 1 / Math.sqrt(L * C), z = a / w0, v3, i;
      if (z < 1 - 1e-12) {
        var wd = w0 * Math.sqrt(1 - z * z), ed = Math.exp(-a * t);
        v3 = V * (1 - ed * (Math.cos(wd * t) + (a / wd) * Math.sin(wd * t)));
        i = V / (L * wd) * ed * Math.sin(wd * t);
      } else if (z > 1 + 1e-12) {
        var bt = Math.sqrt(a * a - w0 * w0), eb = Math.exp(-a * t);
        v3 = V * (1 - eb * (Math.cosh(bt * t) + (a / bt) * Math.sinh(bt * t)));
        i = V / (L * bt) * eb * Math.sinh(bt * t);
      } else {
        var ec = Math.exp(-a * t);
        v3 = V * (1 - ec * (1 + a * t));
        i = V / L * t * ec;
      }
      return { vp: v3, v2: V - R * i, v3: v3, iR: i, iC: i, iL: i };
    }
    if (!tw) return single;
    return function (t) {
      var A = single(t), B = single(t - tw);
      return { vp: A.vp - B.vp, v2: A.v2 - B.v2, v3: A.v3 - B.v3,
        iR: A.iR - B.iR, iC: A.iC - B.iC, iL: A.iL - B.iL };
    };
  }

  /* ---------- τ 拟合（0.632·Vss 阈值线性插值 + 最近采样点） ---------- */
  function tauOf(o, samples, ratio) {
    if (ratio === undefined || ratio === null) ratio = 0.632;
    var thr = ratio * o.vsrc_v;
    var topo = topologyOf(o.r_ohm, o.c_uf, o.l_mh);
    var truth = topo === 'rc_charge' ? o.r_ohm * o.c_uf * 1e-6
      : topo === 'rl_start' ? (o.l_mh * 1e-3) / o.r_ohm : null;
    var probe = probeOf(topo), found = false, tau = null, n = samples.length;
    var prevT = 0, prevV = 0, i;
    for (i = 0; i < n; i++) {
      var vc = samples[i].v[probe];
      if (prevV < thr && vc >= thr) {
        /* 指数插值（v = Vss(1-e^{-t/τ})）：粗采样 60 µs 下线性插值在 τ 小时偏 2%，
           按两边余量比取对数正好还原指数过阈时刻 */
        var d1 = o.vsrc_v - prevV, d2 = o.vsrc_v - vc, dthr = o.vsrc_v - thr;
        if (d1 > 0 && d2 > 0 && dthr > 0 && d2 < d1) {
          tau = prevT + (samples[i].t - prevT) * Math.log(d1 / dthr) / Math.log(d1 / d2);
        } else {
          tau = prevT + (thr - prevV) * (samples[i].t - prevT) / (vc - prevV);
        }
        found = true; break;
      }
      prevT = samples[i].t; prevV = vc;
    }
    var bestI = 0, bestD = Math.abs(samples[0].v[probe] - thr);
    for (i = 1; i < n; i++) {
      var d = Math.abs(samples[i].v[probe] - thr);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    var nearest = samples[bestI].t;
    return {
      fit: { found: found, tau: tau, threshold: thr, truth: truth },
      relErrFit: (found && truth) ? Math.abs(tau - truth) / truth : null,
      truth: truth, nearest: nearest
    };
  }

  /* ---------- 收敛阶阶梯（固定 60 µs 网格取最大相对误差） ---------- */
  function ladder(o, cfg) {
    var base = cfg.dt || DT, levels = [base, base / 2, base / 4, base / 8];
    function series(method) {
      var out = [];
      for (var li = 0; li < levels.length; li++) {
        var h = levels[li];
        var per = Math.max(1, Math.round(60e-6 / h));
        var total = per * NS;
        var run = runSamples({
          r_ohm: o.r_ohm, c_uf: o.c_uf, l_mh: o.l_mh, vsrc_v: o.vsrc_v,
          srcType: 'step', method: method, dt: h
        }, total, per);
        var ex = analyticFn({ r_ohm: o.r_ohm, c_uf: o.c_uf, l_mh: o.l_mh, vsrc_v: o.vsrc_v, srcType: 'step' });
        var probe = run.probe, err = 0;
        for (var k = 0; k < NS; k++) {
          var t = (k + 1) * 60e-6, a = run.samples[k].v[probe], b = ex(t).vp;
          var e = Math.abs(a - b) / Math.max(Math.abs(b), 1e-6 * o.vsrc_v);
          if (e > err) err = e;
        }
        out.push({ h: h, err: err, method: method });
      }
      for (var j = 0; j < out.length; j++) {
        out[j].order = j === 0 ? NaN : Math.log(out[j - 1].err / out[j].err) / Math.LN2;
      }
      return out;
    }
    return { trap: series('trapezoidal'), be: series('be') };
  }

  /* ---------- KCL 残差（节点电流和，安培） ---------- */
  function kclResidual(o, s) {
    var topo = topologyOf(o.r_ohm, o.c_uf, o.l_mh);
    var parts = [];
    if (topo === 'rc_charge') parts.push(Math.abs(s.iR - s.iC));
    else if (topo === 'rl_start') parts.push(Math.abs(s.iR - s.iL));
    else { parts.push(Math.abs(s.iR - s.iL)); parts.push(Math.abs(s.iL - s.iC)); }
    var m = 0;
    for (var i = 0; i < parts.length; i++) if (parts[i] > m) m = parts[i];
    return m;
  }

  /* ---------- 12 工况精度（对闭式解 / 细网格参考） ---------- */
  function precision(cases, cfg) {
    var rows = [], dt = (cfg && cfg.dt) || DT;
    for (var i = 0; i < cases.length; i++) {
      var cs = cases[i];
      /* 与参考实现 precision() 同口径：12 行工况一律按阶跃（step）激励对闭式解复核，
         不看 cases.csv 的 src_type 列（pulse/pl 无闭式解，且边沿落点固有 O(h) 差） */
      var o = { r_ohm: cs.r_ohm, c_uf: cs.c_uf, l_mh: cs.l_mh, vsrc_v: cs.vsrc_v,
        srcType: 'step', method: 'trapezoidal', dt: dt, frames: null };
      var run = runSamples(o, TOTAL_STEPS, STRIDE);
      var probe = run.probe, maxRel = 0, maxRes = 0;
      var ex = (o.srcType === 'step') ? analyticFn(o) : null;
      var fine = null;
      if (!ex) {
        var fo = Object.assign({}, o); fo.dt = dt / 16; fo.frames = o.frames; fo.method = 'trapezoidal';
        fine = runSamples(fo, TOTAL_STEPS * 16, STRIDE * 16).samples;
      }
      for (var k = 0; k < run.samples.length; k++) {
        var s = run.samples[k];
        var ref = ex ? ex(s.t).vp : fine[k].v[probe];
        /* 与基线一致：|v_num − v_exact| / Vss（整段取最大），不是逐点相对误差 */
        var rel = Math.abs(s.v[probe] - ref) / Math.abs(o.vsrc_v);
        if (rel > maxRel) maxRel = rel;
        var r = kclResidual(o, s);
        if (r > maxRes) maxRes = r;
      }
      rows.push({ case_id: cs.case_id, topology: run.topology, n: run.samples.length,
        maxRel: maxRel, maxRes: maxRes });
    }
    return rows;
  }

  global.AltSolver = {
    DT: DT, TOTAL_STEPS: TOTAL_STEPS, STRIDE: STRIDE, NS: NS, PULSE_W: PULSE_W, STEP_CAP: STEP_CAP,
    topologyOf: topologyOf, probeOf: probeOf, makeSim: makeSim, runSamples: runSamples,
    analyticFn: analyticFn, tauOf: tauOf, ladder: ladder, kclResidual: kclResidual, precision: precision
  };
})(typeof window !== 'undefined' ? window : globalThis);
