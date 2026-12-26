/* alt1 app.js — UI 薄层：DOM 契约 + window.__sim + SVG 折线渲染 + CSV 导出
   依赖 js/solver.js 暴露的 window.AltSolver；无框架、无构建、无外部依赖。 */
(function () {
  'use strict';
  var S = window.AltSolver;
  var DT = S.DT, TOTAL = S.TOTAL_STEPS, STRIDE = S.STRIDE, NS = S.NS;

  function $(id) { return document.getElementById(id); }
  function fx(n) { return (Math.round(n * 10) / 10).toString(); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pct(num, ref) {
    var d = Math.abs(num - ref) / Math.max(Math.abs(ref), 1e-12);
    return (d * 100).toFixed(3) + '%';
  }

  /* ---------------- 状态 ---------------- */
  var state = { r_ohm: 1000, c_uf: 1, l_mh: 0, vsrc_v: 5,
    srcType: 'step', method: 'trapezoidal', scale: 1 };
  var notices = [];
  var ready = false;
  var playing = false, rafId = 0, lastTs = 0;
  var steps = 0, playedIndex = 0;
  var fpsArr = [];

  var solverDef = {};
  var cases = [], sweep = [], stimulus = { frames: [] };
  var tableRows = [], tableMethod = null;
  var snapObj = null;
  var svgNodes = {};
  var kclNodes = {};

  var DEFAULT_HINT = '提示：拖动滑块即时重算；单步 = 24 步 = 60 µs；播放每帧最多推进 8 步。';

  /* ---------------- 素材解析 ---------------- */
  function parseCsv(txt) {
    var lines = String(txt || '').replace(/\r/g, '').split('\n');
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].trim() === '') continue;
      out.push(lines[i].split(','));
    }
    return out;
  }

  /* 带单位/前缀/科学计数法的数值解析：返回值按列基准单位折算（base 为列单位对应 SI 倍数） */
  function parseField(txt, base, dflt) {
    if (txt === undefined || txt === null) return dflt;
    var s = String(txt).trim();
    if (s === '') return dflt;
    var m = /[-+]?[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?/.exec(s);
    if (!m) return dflt;
    var v = parseFloat(m[0]);
    if (!isFinite(v)) return dflt;
    var tail = s.slice(m.index + m[0].length).trim();
    if (!tail) return v;                  // 裸数字：本身已按列基准单位给出
    var mult = 1;
    if (/^[kK]/.test(tail)) mult = 1e3;
    else if (/^M/.test(tail)) mult = 1e6;
    else if (/^G/.test(tail)) mult = 1e9;
    else if (/^m/.test(tail)) mult = 1e-3;
    else if (/^(n|纳)/.test(tail)) mult = 1e-9;
    else if (/^(u|µ|μ|微)/.test(tail)) mult = 1e-6;
    else if (/^(p|皮)/.test(tail)) mult = 1e-12;
    return (v * mult) / base;
  }

  function buildCases(rows) {
    var head = rows[0].map(function (h) { return h.trim(); });
    var idx = {};
    for (var i = 0; i < head.length; i++) idx[head[i]] = i;
    var out = [];
    for (var r = 1; r < rows.length; r++) {
      var c = rows[r];
      var topo = String(c[idx.topology] || '').trim();
      var cs = {
        case_id: String(c[idx.case_id] || '').trim(),
        topology: topo,
        r_ohm: parseField(c[idx.R_ohm], 1, 1000),
        l_mh: parseField(c[idx.L_mh], 1e-3, 0),
        c_uf: parseField(c[idx.C_uf], 1e-6, 1),
        vsrc_v: parseField(c[idx.Vsrc_V], 1, 5),
        src_type: String(c[idx.src_type] || 'step').trim(),
        node_count: Number(c[idx.node_count]) || 0,
        note: String(c[idx.note] || '').trim()
      };
      // rl_start 的 C 列不进网表（基线口径：置 0 才是 RL）
      if (topo === 'rl_start') cs.c_uf = 0;
      out.push(cs);
    }
    return out;
  }

  function buildSweep(rows) {
    var out = [];
    for (var r = 1; r < rows.length; r++) {
      out.push({ r_ohm: Number(rows[r][0]), c_uf: Number(rows[r][1]), vsrc_v: Number(rows[r][2]) });
    }
    return out;
  }

  function buildStimulus(rows) {
    var frames = [];
    for (var r = 1; r < rows.length; r++) {
      frames.push({ frame: Number(rows[r][0]), t_ms: Number(rows[r][1]), v: Number(rows[r][2]),
        v_in_V: Number(rows[r][2]) });
    }
    return { frames: frames, n: frames.length };
  }

  function stimulusCsv() {
    var lines = ['frame,t_ms,v_in_V'];
    for (var i = 0; i < stimulus.frames.length; i++) {
      var f = stimulus.frames[i];
      lines.push(f.frame + ',' + f.t_ms.toFixed(2) + ',' + f.v.toFixed(4));
    }
    return lines.join('\n') + '\n';
  }

  function stimulusWithSeed(seed) {
    var s = (Number(seed) >>> 0) || 1;
    var out = [];
    for (var i = 0; i < NS; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      var u = s / 4294967296;
      out.push(Number((u * 3.3).toFixed(4)));
    }
    return out;
  }

  /* ---------------- 参数与求解 ---------------- */
  function opt() {
    var o = { r_ohm: state.r_ohm, c_uf: state.c_uf, l_mh: state.l_mh, vsrc_v: state.vsrc_v,
      srcType: state.srcType, method: state.method };
    if (state.srcType === 'pl') o.frames = stimulus.frames;
    return o;
  }

  function topology() { return S.topologyOf(state.r_ohm, state.c_uf, state.l_mh); }
  function thresholdV() { return 0.632 * state.vsrc_v; }

  function tauTruth() {
    var topo = topology();
    if (topo === 'rc_charge') return state.r_ohm * state.c_uf * 1e-6;
    if (topo === 'rl_start') return (state.l_mh * 1e-3) / state.r_ohm;
    return null;
  }

  function zetaOf() {
    var C = state.c_uf * 1e-6, L = state.l_mh * 1e-3;
    if (L <= 0 || C <= 0) return null;
    return 0.5 * state.r_ohm * Math.sqrt(C / L);
  }

  function computeSnap() {
    var o = opt();
    var run = S.runSamples(o, TOTAL, STRIDE);
    var samples = run.samples;
    var tau = S.tauOf(o, samples);
    var maxRes = 0;
    for (var i = 0; i < samples.length; i++) {
      var r = S.kclResidual(o, samples[i]);
      if (r > maxRes) maxRes = r;
    }
    snapObj = {
      state: clone(state), topology: run.topology, probe: run.probe, samples: samples,
      tau: tau, maxRes: maxRes, dt: DT, method: state.method, srcType: state.srcType,
      steps: TOTAL, n: samples.length,
      v0: S.makeSim(o).state().v[run.probe]
    };
    playedIndex = Math.min(NS, Math.floor(steps / STRIDE));
    return snapObj;
  }

  /* ---------------- 误差表（sweep.csv 12 行） ---------------- */
  function buildTable() {
    if (tableMethod === state.method && tableRows.length) return tableRows;
    var tol = (solverDef.tau_fit_tol !== undefined ? solverDef.tau_fit_tol : 1e-3);
    var rows = [];
    for (var i = 0; i < sweep.length; i++) {
      var sw = sweep[i];
      var o = { r_ohm: sw.r_ohm, c_uf: sw.c_uf, l_mh: 0, vsrc_v: sw.vsrc_v,
        srcType: 'step', method: state.method };
      var run = S.runSamples(o, TOTAL, STRIDE);
      var tau = S.tauOf(o, run.samples);
      var closed = sw.r_ohm * sw.c_uf * 1e-6;
      var fit = tau.fit.tau;
      var rel = Math.abs(fit - closed) / closed;
      rows.push({ r_ohm: sw.r_ohm, c_uf: sw.c_uf, l_mh: 0, vsrc_v: sw.vsrc_v,
        tauClosed: closed, tauFit: fit, relErr: rel, pass: rel <= tol,
        topo: 'rc_charge', topology: 'rc_charge', case_id: 'SW-' + (i + 1) });
    }
    tableRows = rows;
    tableMethod = state.method;
    return rows;
  }

  function rowCells(r) {
    return [String(r.r_ohm), String(r.c_uf), '0',
      (r.tauClosed * 1000).toFixed(3), (r.tauFit * 1000).toFixed(3),
      (r.relErr * 100).toFixed(3) + '%'];
  }

  function errorCsv() {
    buildTable();
    var lines = ['电阻(Ω),电容(µF),电感(mH),闭式时间常数(ms),拟合时间常数(ms),相对误差'];
    for (var i = 0; i < tableRows.length; i++) lines.push(rowCells(tableRows[i]).join(','));
    return lines.join('\n') + '\n';
  }

  /* ---------------- 采样导出 / 读回 ---------------- */
  function sampleCsv() {
    var samples = snapObj.samples, probe = snapObj.probe;
    var o = opt(), ex = S.analyticFn(o);
    var lines = ['t_s,v_probe_v,v_exact_v,i_r_a,i_c_a,i_l_a,kcl_res_a'];
    for (var i = 0; i < samples.length; i++) {
      var s = samples[i];
      var res = S.kclResidual(o, s);
      lines.push([
        s.t.toPrecision(12), s.v[probe].toPrecision(12), ex(s.t).vp.toPrecision(12),
        s.iR.toPrecision(12), s.iC.toPrecision(12), s.iL.toPrecision(12),
        res.toPrecision(12)
      ].join(','));
    }
    return lines.join('\n') + '\n';
  }

  function roundTrip() {
    var samples = snapObj.samples, probe = snapObj.probe, o = opt();
    var lines = parseCsv(sampleCsv());
    var n = samples.length, matched = 0;
    for (var i = 0; i < n && i + 1 < lines.length; i++) {
      var c = lines[i + 1], s = samples[i];
      var res = S.kclResidual(o, s);
      var want = [s.t, s.v[probe], s.iR, s.iC, s.iL, res];
      var got = [Number(c[0]), Number(c[1]), Number(c[3]), Number(c[4]), Number(c[5]), Number(c[6])];
      var ok = true;
      for (var k = 0; k < want.length; k++) {
        if (!(Math.abs(got[k] - want[k]) <= 1e-9 * Math.max(1, Math.abs(want[k])))) ok = false;
      }
      if (ok) matched++;
    }
    var sl = parseCsv(stimulusCsv());
    var sm = 0, sn = stimulus.frames.length;
    for (var j = 0; j < sn && j + 1 < sl.length; j++) {
      var fr = stimulus.frames[j], row = sl[j + 1];
      if (Number(row[0]) === fr.frame && Math.abs(Number(row[1]) - fr.t_ms) < 1e-9 &&
        Math.abs(Number(row[2]) - fr.v) < 1e-9) sm++;
    }
    return { samples: { ok: matched === n, n: n, matched: matched },
      stimulus: { ok: sm === sn, n: sn, matched: sm } };
  }

  function download(name, text) {
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 800);
  }

  /* ---------------- 闭式对照 ---------------- */
  function compareRows() {
    var topo = topology();
    var o = opt(), ex = S.analyticFn(o);
    var samples = snapObj.samples, probe = snapObj.probe, vss = state.vsrc_v;
    var rows = [];
    if (topo === 'rc_charge') {
      var tau = state.r_ohm * state.c_uf * 1e-6;
      var fit = snapObj.tau.fit.tau;
      rows.push({ name: 'τ = R·C', closed: (tau * 1000).toFixed(3) + ' ms',
        num: (fit * 1000).toFixed(3) + ' ms', rel: pct(fit, tau) });
      var c6 = ex(6e-3).vp, n6 = samples[NS - 1].v[probe];
      rows.push({ name: 'v(6 ms)', closed: c6.toFixed(3) + ' V',
        num: n6.toFixed(3) + ' V', rel: pct(n6, c6) });
      var c0 = ex(0).vp, n0 = snapObj.v0;
      rows.push({ name: 'v(0)', closed: c0.toFixed(3) + ' V',
        num: n0.toFixed(3) + ' V', rel: pct(n0, c0) });
    } else if (topo === 'rlc_step') {
      var z = zetaOf() || 0;
      var C = state.c_uf * 1e-6, L = state.l_mh * 1e-3;
      var wn = 1 / Math.sqrt(L * C);
      var wd = wn * Math.sqrt(Math.max(1e-9, 1 - z * z));
      var MpCl = z < 1 ? Math.exp(-z * Math.PI / Math.sqrt(1 - z * z)) * 100 : 0;
      var tpCl = Math.PI / wd;
      var vmax = 0, tmax = 0;
      for (var i = 0; i < samples.length; i++) {
        var vv = samples[i].v[probe];
        if (vv > vmax) { vmax = vv; tmax = samples[i].t; }
      }
      var MpNum = (vmax / vss - 1) * 100;
      rows.push({ name: '超调量 Mp', closed: MpCl.toFixed(3) + ' %',
        num: MpNum.toFixed(3) + ' %', rel: pct(MpNum, MpCl || 1e-12) });
      rows.push({ name: '峰值时间 tp', closed: (tpCl * 1000).toFixed(3) + ' ms',
        num: (tmax * 1000).toFixed(3) + ' ms', rel: pct(tmax, tpCl) });
      rows.push({ name: 'τ（二阶无闭式）', closed: '无闭式',
        num: '无闭式（ζ = ' + z.toFixed(3) + '）', rel: '—' });
    } else {
      var tauL = (state.l_mh * 1e-3) / state.r_ohm;
      rows.push({ name: 'τ = L/R（一阶 L 支路）', closed: (tauL * 1000).toFixed(3) + ' ms',
        num: '无 63.2% 拟合口径（用 L/R 闭式）', rel: '—' });
      var e6 = ex(6e-3).vp, l6 = samples[NS - 1].v[probe];
      rows.push({ name: 'v(6 ms)', closed: e6.toFixed(3) + ' V',
        num: l6.toFixed(3) + ' V', rel: pct(l6, e6) });
      var e0 = ex(0).vp, l0 = snapObj.v0;
      rows.push({ name: 'v(0)', closed: e0.toFixed(3) + ' V',
        num: l0.toFixed(3) + ' V', rel: pct(l0, e0) });
    }
    return rows;
  }

  function formulaHtml() {
    var topo = topology();
    if (topo === 'rc_charge') {
      return '<div>τ = R·C，v(t) = Vss·(1 − exp(−t/τ))</div>' +
        '<div>Vss = ' + state.vsrc_v.toFixed(3) + ' V，τ = ' +
        (state.r_ohm * state.c_uf * 1e-3).toFixed(3) + ' ms，阈值 = 0.632·Vss</div>';
    }
    if (topo === 'rlc_step') {
      var z = zetaOf() || 0;
      return '<div>ζ = R/2·√(C/L) = ' + z.toFixed(3) +
        '，ωn = 1/√(LC)，ωd = ωn·√(1−ζ²)</div>' +
        '<div>Mp = exp(−ζπ/√(1−ζ²)) × 100%，tp = π/ωd；τ 无闭式，改给 ζ 与 Mp 公式</div>';
    }
    return '<div>τ = L/R，v(t) = Vss·exp(−t/τ)</div>' +
      '<div>L 支路一阶，无 63.2% 拟合口径，τ 用 L/R = ' +
      ((state.l_mh * 1e-3) / state.r_ohm * 1000).toFixed(3) + ' ms</div>';
  }

  function tableNoteHtml() {
    return '<span>阈值 0.632·Vss；判定 τ 拟合相对误差 ≤ ' +
      (solverDef.tau_fit_tol !== undefined ? solverDef.tau_fit_tol : 1e-3) + '</span>';
  }

  /* ---------------- 几何 ---------------- */
  var WV = { W: 960, H: 540, ml: 58, mr: 16, mt: 14, mb: 38 };
  var KV = { W: 960, H: 200, ml: 58, mr: 16, mt: 14, mb: 30 };

  function yMaxOf() { return Math.max(6, Math.ceil(state.vsrc_v * 1.15 - 1e-9)); }
  function xMapW() { var x0 = WV.ml, x1 = WV.W - WV.mr; return function (tms) { return x0 + (tms / 6) * (x1 - x0); }; }
  function yMapW() { var y0 = WV.mt, y1 = WV.H - WV.mb, ym = yMaxOf(); return function (v) { return y1 - (v / ym) * (y1 - y0); }; }

  function waveGeo() {
    var ym = yMaxOf(), xT = [], yT = [], i;
    for (i = 0; i < 13; i++) xT.push(i * 0.5);
    for (i = 0; i < 7; i++) yT.push(i * ym / 6);
    var x0 = WV.ml, x1 = WV.W - WV.mr, y0 = WV.mt, y1 = WV.H - WV.mb;
    var fit = snapObj ? snapObj.tau.fit : { tau: null, threshold: thresholdV() };
    var samples = snapObj ? snapObj.samples : [];
    return {
      box: { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 },
      plot: { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 },
      w: WV.W, h: WV.H,
      xMax: 6, xMaxMs: 6, xStep: 0.5, xTicks: 13, xTicksMs: xT,
      yMax: ym, yStep: ym / 6, yTicks: 7, yTicksV: yT,
      lastT: samples.length ? samples[samples.length - 1].t : 0,
      tau: fit.tau, threshold: fit.threshold, probe: snapObj ? snapObj.probe : 2,
      topology: snapObj ? snapObj.topology : topology()
    };
  }

  function kclGeo() {
    var box = { left: KV.ml, top: KV.mt, right: KV.W - KV.mr, bottom: KV.H - KV.mb };
    box.width = box.right - box.left; box.height = box.bottom - box.top;
    var logMin = -18, logMax = -8, tickLogs = [];
    for (var i = logMin; i <= logMax; i++) tickLogs.push(i);
    var refValue = 1e-9;
    var refY = box.bottom - ((Math.log10(refValue) - logMin) / (logMax - logMin)) * (box.bottom - box.top);
    var maxRes = snapObj ? snapObj.maxRes : 0;
    return { logMin: logMin, logMax: logMax, tickLogs: tickLogs, pointCount: NS,
      refValue: refValue, maxResidual: maxRes, box: box, height: KV.H, width: KV.W,
      refPctTop: (refY / KV.H) * 100, refY: refY };
  }

  /* ---------------- SVG 渲染 ---------------- */
  function buildWave() {
    var svg = $('wave');
    var xm = xMapW(), ym = yMapW();
    var x0 = WV.ml, x1 = WV.W - WV.mr, y0 = WV.mt, y1 = WV.H - WV.mb;
    var ymx = yMaxOf();
    var p = [], i, t, v;
    p.push('<rect x="0" y="0" width="' + WV.W + '" height="' + WV.H + '" fill="#fffdf8"/>');
    for (i = 0; i < 13; i++) {
      t = i * 0.5;
      p.push('<line data-role="grid" x1="' + fx(xm(t)) + '" y1="' + y0 + '" x2="' + fx(xm(t)) +
        '" y2="' + y1 + '" stroke="' + (i % 2 ? '#f0ebdf' : '#e4decb') + '" stroke-width="1"/>');
    }
    for (i = 0; i < 7; i++) {
      v = i * ymx / 6;
      p.push('<line data-role="grid" x1="' + x0 + '" y1="' + fx(ym(v)) + '" x2="' + x1 +
        '" y2="' + fx(ym(v)) + '" stroke="#e4decb" stroke-width="1"/>');
    }
    p.push('<line x1="' + x0 + '" y1="' + y1 + '" x2="' + x1 + '" y2="' + y1 +
      '" stroke="#8d8676" stroke-width="1.4"/>');
    p.push('<line x1="' + x0 + '" y1="' + y0 + '" x2="' + x0 + '" y2="' + y1 +
      '" stroke="#8d8676" stroke-width="1.4"/>');
    for (i = 0; i < 13; i++) {
      p.push('<text x="' + fx(xm(i * 0.5)) + '" y="' + (y1 + 15) +
        '" font-size="11" text-anchor="middle" fill="#6d6455">' + (i * 0.5).toFixed(1) + '</text>');
    }
    for (i = 0; i < 7; i++) {
      v = i * ymx / 6;
      p.push('<text x="' + (x0 - 7) + '" y="' + fx(ym(v) + 4) +
        '" font-size="11" text-anchor="end" fill="#6d6455">' + v.toFixed(1) + '</text>');
    }
    p.push('<text x="' + ((x0 + x1) / 2) + '" y="' + (WV.H - 6) +
      '" font-size="12" text-anchor="middle" fill="#5c5345">t (ms)</text>');
    var ymB = (y0 + y1) / 2;
    p.push('<text x="15" y="' + ymB + '" font-size="12" text-anchor="middle" fill="#5c5345" transform="rotate(-90 15 ' +
      ymB + ')">v (V)</text>');
    var thr = thresholdV();
    p.push('<line data-role="wave-threshold" x1="' + x0 + '" y1="' + fx(ym(thr)) + '" x2="' + x1 +
      '" y2="' + fx(ym(thr)) + '" stroke="#c0392b" stroke-width="1.6" stroke-dasharray="7 5"/>');
    p.push('<text x="' + (x1 - 4) + '" y="' + fx(ym(thr) - 5) +
      '" font-size="11" text-anchor="end" fill="#a3271b">0.632·Vss = ' + thr.toFixed(3) + ' V</text>');
    p.push('<polyline data-role="wave-future" fill="none" stroke="#9fb3c8" stroke-width="2" stroke-dasharray="6 5" points=""/>');
    p.push('<polyline data-role="wave-walked" fill="none" stroke="#2b6fd0" stroke-width="2" stroke-linejoin="round" points=""/>');
    p.push('<circle data-role="wave-head" r="3" fill="#2b6fd0" cx="-10" cy="-10"/>');
    svg.innerHTML = p.join('');
    svgNodes = {
      svg: svg,
      walked: svg.querySelector('[data-role="wave-walked"]'),
      future: svg.querySelector('[data-role="wave-future"]'),
      head: svg.querySelector('[data-role="wave-head"]')
    };
  }

  function updateWave() {
    if (!snapObj || !svgNodes.walked) return;
    var samples = snapObj.samples, probe = snapObj.probe;
    var xm = xMapW(), ym = yMapW();
    var wk = [], fu = [], i, s;
    wk.push(fx(xm(0)) + ',' + fx(ym(snapObj.v0)));
    for (i = 0; i < playedIndex && i < samples.length; i++) {
      s = samples[i];
      wk.push(fx(xm(s.t * 1000)) + ',' + fx(ym(s.v[probe])));
    }
    for (i = playedIndex; i < samples.length; i++) {
      s = samples[i];
      fu.push(fx(xm(s.t * 1000)) + ',' + fx(ym(s.v[probe])));
    }
    svgNodes.walked.setAttribute('points', wk.join(' '));
    svgNodes.future.setAttribute('points', fu.join(' '));
    if (svgNodes.head) {
      var last = wk[wk.length - 1].split(',');
      svgNodes.head.setAttribute('cx', last[0]);
      svgNodes.head.setAttribute('cy', last[1]);
    }
    // τ 标记
    var m = $('tau-marker'), txt = $('tau-marker-text');
    var fit = snapObj.tau.fit, truth = snapObj.tau.truth;
    var tMark = fit.found ? fit.tau : truth;
    if (tMark === null || tMark === undefined) {
      m.style.left = '50%'; m.style.top = '8%';
      txt.textContent = 'τ 无闭式（二阶）· v = ' + thresholdV().toFixed(3) + ' V';
    } else {
      m.style.left = (xm(tMark * 1000) / WV.W * 100) + '%';
      m.style.top = (ym(thresholdV()) / WV.H * 100) + '%';
      txt.textContent = 'τ = ' + (tMark * 1000).toFixed(3) + ' ms · v = ' + thresholdV().toFixed(3) + ' V';
    }
  }

  function buildKcl() {
    var svg = $('kcl');
    var box = { left: KV.ml, top: KV.mt, right: KV.W - KV.mr, bottom: KV.H - KV.mb };
    var logMin = -18, logMax = -8;
    function yOf(lg) {
      var c = Math.max(logMin, Math.min(logMax, lg));
      return box.bottom - ((c - logMin) / (logMax - logMin)) * (box.bottom - box.top);
    }
    var p = [], i;
    p.push('<rect x="0" y="0" width="' + KV.W + '" height="' + KV.H + '" fill="#fffdf8"/>');
    for (i = logMin; i <= logMax; i++) {
      p.push('<line data-role="kcl-grid" x1="' + box.left + '" y1="' + fx(yOf(i)) + '" x2="' + box.right +
        '" y2="' + fx(yOf(i)) + '" stroke="#ece6d8" stroke-width="1"/>');
      p.push('<text x="' + (box.left - 6) + '" y="' + fx(yOf(i) + 3.5) +
        '" font-size="10" text-anchor="end" fill="#6d6455">1e' + i + '</text>');
    }
    p.push('<line x1="' + box.left + '" y1="' + box.top + '" x2="' + box.left + '" y2="' + box.bottom +
      '" stroke="#8d8676" stroke-width="1.2"/>');
    p.push('<line x1="' + box.left + '" y1="' + box.bottom + '" x2="' + box.right + '" y2="' + box.bottom +
      '" stroke="#8d8676" stroke-width="1.2"/>');
    p.push('<line data-role="kcl-ref" x1="' + box.left + '" y1="' + fx(yOf(-9)) + '" x2="' + box.right +
      '" y2="' + fx(yOf(-9)) + '" stroke="#3d6ea8" stroke-width="1.4" stroke-dasharray="6 4"/>');
    p.push('<polyline data-role="kcl-curve" fill="none" stroke="#2b6fd0" stroke-width="1.8" points=""/>');
    p.push('<text x="' + ((box.left + box.right) / 2) + '" y="' + (KV.H - 6) +
      '" font-size="11" text-anchor="middle" fill="#5c5345">t (ms)</text>');
    svg.innerHTML = p.join('');
    kclNodes = { svg: svg, curve: svg.querySelector('[data-role="kcl-curve"]') };
    var lbl = $('kcl-ref-label');
    lbl.style.top = (yOf(-9) / KV.H * 100 - 6) + '%';
    lbl.textContent = '10⁻⁹ A';
  }

  function updateKcl() {
    if (!snapObj || !kclNodes.curve) return;
    var box = { left: KV.ml, right: KV.W - KV.mr, top: KV.mt, bottom: KV.H - KV.mb };
    var logMin = -18, logMax = -8;
    var samples = snapObj.samples, o = opt();
    var pts = [];
    for (var i = 0; i < samples.length; i++) {
      var res = S.kclResidual(o, samples[i]);
      var lg = Math.log(res > 0 ? res : 1e-18) / Math.LN10;
      lg = Math.max(logMin, Math.min(logMax, lg));
      var x = box.left + (i / Math.max(1, samples.length - 1)) * (box.right - box.left);
      var y = box.bottom - ((lg - logMin) / (logMax - logMin)) * (box.bottom - box.top);
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    }
    kclNodes.curve.setAttribute('points', pts.join(' '));
  }

  /* ---------------- 读数与 DOM ---------------- */
  function setText(id, txt) { var el = $(id); if (el) el.textContent = txt; }

  function updateReads() {
    var topo = topology();
    var truth = tauTruth();
    if (topo === 'rlc_step') setText('read-tau', '无闭式（二阶）');
    else setText('read-tau', (truth * 1000).toFixed(3) + ' ms');
    setText('read-vss', state.vsrc_v.toFixed(3) + ' V');
    setText('read-thr', thresholdV().toFixed(3) + ' V');
    setText('read-i0', (state.vsrc_v / state.r_ohm * 1000).toFixed(3) + ' mA');
    setText('read-kcl', (snapObj ? snapObj.maxRes : 0).toExponential(3) + ' A');
    setText('read-steps', Math.round(steps) + ' / ' + TOTAL);

    if (topo === 'rlc_step') {
      var z = zetaOf() || 0;
      if (z < 1) {
        var Mp = Math.exp(-z * Math.PI / Math.sqrt(1 - z * z)) * 100;
        var wn = 1 / Math.sqrt(state.c_uf * 1e-6 * state.l_mh * 1e-3);
        var tp = Math.PI / (wn * Math.sqrt(1 - z * z));
        setText('read-mp', Mp.toFixed(2) + ' %');
        setText('read-tp', (tp * 1000).toFixed(3) + ' ms');
      } else {
        setText('read-mp', '—');
        setText('read-tp', '—');
      }
    } else {
      setText('read-mp', '—');
      setText('read-tp', '—');
    }
    var fm = median(fpsArr);
    setText('read-fps', fpsArr.length ? fm.toFixed(1) : '—');
    // 滑块读数
    setText('sl-r-t', String(Math.round(state.r_ohm)) + ' Ω');
    setText('sl-c-t', state.c_uf.toFixed(2) + ' µF');
    setText('sl-l-t', String(state.l_mh) + ' mH');
    setText('sl-v-t', state.vsrc_v.toFixed(1) + ' V');
    // 控件回填
    var sr = $('sl-r'), sc = $('sl-c'), sl = $('sl-l'), sv = $('sl-v');
    if (sr) sr.value = String(state.r_ohm);
    if (sc) sc.value = String(state.c_uf);
    if (sl) sl.value = String(state.l_mh);
    if (sv) sv.value = String(state.vsrc_v);
    var sm = $('sel-method'), ss = $('sel-src');
    if (sm) sm.value = state.method;
    if (ss) ss.value = state.srcType;
  }

  function renderErrTable() {
    var rows = buildTable();
    var body = $('errtable-body');
    var html = [], fails = 0;
    for (var i = 0; i < rows.length; i++) {
      var cells = rowCells(rows[i]);
      if (!rows[i].pass) fails++;
      html.push('<tr' + (rows[i].pass ? '' : ' class="err"') + '>' +
        cells.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>');
    }
    body.innerHTML = html.join('');
    setText('errtable-fail', fails + ' / ' + rows.length);
  }

  function renderCompare() {
    var rows = compareRows();
    var html = [];
    for (var i = 0; i < rows.length; i++) {
      html.push('<tr><td>' + rows[i].name + '</td><td>' + rows[i].closed + '</td><td>' +
        rows[i].num + '</td><td>' + rows[i].rel + '</td></tr>');
    }
    $('compare-body').innerHTML = html.join('');
    $('formula-box').innerHTML = formulaHtml();
  }

  function syncHint() {
    var h = $('hint');
    if (!h) return;
    h.textContent = notices.length ? ('⚠ ' + notices.join('；')) : DEFAULT_HINT;
  }

  function renderAll() {
    buildWave();
    updateWave();
    buildKcl();
    updateKcl();
    renderCompare();
    updateReads();
    syncHint();
  }

  /* ---------------- 参数变更 ---------------- */
  function writeUrl() {
    var q = '?r=' + state.r_ohm + '&c=' + state.c_uf + '&l=' + state.l_mh +
      '&v=' + state.vsrc_v + '&scale=' + state.scale;
    try { history.replaceState(null, '', q); } catch (e) { /* 忽略 */ }
  }

  function setState(p) {
    notices = [];
    if (!p || typeof p !== 'object') { notices.push('参数对象无效'); syncHint(); return false; }
    var nx = { r_ohm: state.r_ohm, c_uf: state.c_uf, l_mh: state.l_mh, vsrc_v: state.vsrc_v,
      srcType: state.srcType, method: state.method, scale: state.scale };
    var err = null;
    var rRaw = p.r_ohm !== undefined ? p.r_ohm : p.r;
    var cRaw = p.c_uf !== undefined ? p.c_uf : p.c;
    var lRaw = p.l_mh !== undefined ? p.l_mh : p.l;
    var vRaw = p.vsrc_v !== undefined ? p.vsrc_v : (p.v !== undefined ? p.v : p.vsrc);

    if (rRaw !== undefined) {
      var rv = Number(rRaw);
      if (!isFinite(rv)) err = 'R 不是数字';
      else if (rv <= 0) err = 'R 必须大于 0：时间常数无定义，未改动';
      else if (rv > 1e6) err = 'R 超出范围 (0, 1e6]';
      else nx.r_ohm = rv;
    }
    if (!err && cRaw !== undefined) {
      var cv = Number(cRaw);
      if (!isFinite(cv)) err = 'C 不是数字';
      else if (cv < 0) err = 'C 必须大于 0';
      else if (cv > 10) err = 'C 超出范围 (0, 10]';
      else nx.c_uf = cv;
    }
    if (!err && lRaw !== undefined) {
      var lv = Number(lRaw);
      if (!isFinite(lv)) err = 'L 不是数字';
      else if (lv < 0) err = 'L 不能为负';
      else if (lv > 1000) err = 'L 超出范围 [0, 1000]';
      else nx.l_mh = lv;
    }
    if (!err && vRaw !== undefined) {
      var vv = Number(vRaw);
      if (!isFinite(vv)) err = '源电压不是数字';
      else if (vv <= 0) err = '源电压必须大于 0';
      else if (vv > 50) err = '源电压超出范围 (0, 50]';
      else nx.vsrc_v = vv;
    }
    var sRaw = p.srcType !== undefined ? p.srcType : p.src;
    if (!err && sRaw !== undefined) {
      var st = String(sRaw);
      if (st !== 'step' && st !== 'pulse' && st !== 'pl') err = '未知激励类型：' + st;
      else nx.srcType = st;
    }
    if (!err && p.method !== undefined) {
      var mt = String(p.method);
      if (mt !== 'trapezoidal' && mt !== 'be') err = '未知积分方法：' + mt;
      else nx.method = mt;
    }
    if (!err && p.scale !== undefined) {
      var sc = Number(p.scale);
      if (!isFinite(sc) || sc < 0.25 || sc > 4) err = '缩放倍率必须在 0.25–4 之间';
      else nx.scale = sc;
    }
    if (!err && nx.c_uf <= 0 && nx.l_mh <= 0) err = 'C 必须大于 0（或给 L > 0 按 RL 处理）';

    if (err) { notices.push(err); syncHint(); return false; }

    state = nx;
    losePlay();
    steps = 0;
    writeUrl();
    recompute();
    return true;
  }

  function afterBootNotice() {
    if (notices.length) syncHint();
  }

  function applyPreset(name) {
    if (name === 'rc') return setState({ r_ohm: 1000, c_uf: 1, l_mh: 0, vsrc_v: 5 });
    if (name === 'rl') return setState({ r_ohm: 1000, c_uf: 0, l_mh: 100, vsrc_v: 5 });
    if (name === 'rlc') return setState({ r_ohm: 400, c_uf: 1, l_mh: 100, vsrc_v: 5 });
    notices = ['未知预设：' + name];
    syncHint();
    return false;
  }

  /* ---------------- 播放控制 ---------------- */
  function recompute() {
    computeSnap();
    renderErrTable();
    renderAll();
    afterBootNotice();
  }

  function losePlay() {
    playing = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    lastTs = 0;
  }

  function frame(ts) {
    if (!playing) return;
    if (lastTs) {
      var d = ts - lastTs;
      if (d > 1) {
        fpsArr.push(1000 / d);
        if (fpsArr.length > 240) fpsArr.shift();
      }
    }
    lastTs = ts;
    steps = Math.min(TOTAL, steps + 8 * state.scale);
    playedIndex = Math.min(NS, Math.floor(steps / STRIDE));
    updateWave();
    setText('read-steps', Math.round(steps) + ' / ' + TOTAL);
    setText('read-fps', fpsArr.length ? median(fpsArr).toFixed(1) : '—');
    if (steps >= TOTAL) { playing = false; rafId = 0; lastTs = 0; return; }
    rafId = requestAnimationFrame(frame);
  }

  function play() {
    if (playing) return;
    if (steps >= TOTAL) steps = 0;
    playing = true;
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
  }

  function pause() {
    playing = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0; lastTs = 0;
  }

  function reset() {
    losePlay();
    steps = 0;
    playedIndex = 0;
    updateWave();
    updateKcl();
    updateReads();
  }

  function stepOnce() {
    if (playing) pause();
    steps = Math.min(TOTAL, steps + STRIDE);
    playedIndex = Math.min(NS, Math.floor(steps / STRIDE));
    updateWave();
    setText('read-steps', Math.round(steps) + ' / ' + TOTAL);
  }

  /* ---------------- 性能与统计 ---------------- */
  function median(xs) {
    if (!xs || !xs.length) return 0;
    var a = xs.slice().sort(function (p, q) { return p - q; });
    var m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  function perf() {
    var o = opt();
    var t0 = performance.now();
    var run = S.runSamples(o, TOTAL, STRIDE);
    var fullRunMs = performance.now() - t0;
    var sim = S.makeSim(o);
    var N = 200, t1 = performance.now();
    for (var i = 0; i < N; i++) sim.advance();
    var singleStepMs = (performance.now() - t1) / N;
    void run;
    return {
      fpsMedian: median(fpsArr),
      fpsSamples: fpsArr.length,
      fpsMax: fpsArr.length ? Math.max.apply(null, fpsArr) : 0,
      singleStepMs: singleStepMs,
      fullRunMs: fullRunMs,
      n: TOTAL
    };
  }

  function runLive(scale, method) {
    var o = opt();
    if (method) o.method = String(method);
    var sc = (scale === undefined || scale === null) ? state.scale : Number(scale);
    if (!isFinite(sc) || sc <= 0) sc = state.scale;
    var run = S.runSamples(o, TOTAL, STRIDE);
    var per = 8 * sc;
    return {
      frames: Math.max(1, Math.ceil(TOTAL / per)),
      steps: TOTAL,
      perFrame: per,
      samples: run.samples,
      topology: run.topology,
      probe: run.probe,
      method: o.method,
      scale: sc
    };
  }

  function ladder() { return S.ladder(opt(), { dt: DT }); }
  function precision() { return S.precision(cases, { dt: DT, frames: stimulus.frames }); }
  function samples() { return snapObj ? snapObj.samples : []; }
  function series() {
    if (!snapObj) return [];
    var probe = snapObj.probe;
    return snapObj.samples.map(function (s) { return { t: s.t, v: s.v[probe] }; });
  }
  function live() { return snapObj; }

  /* ---------------- window.__sim 契约 ---------------- */
  var sim = {
    get ready() { return ready; },
    get state() { return clone(state); },
    get snap() { return snapObj; },
    get table() { return buildTable(); },
    get notices() { return notices.slice(); },
    get playedIndex() { return playedIndex; },
    get solver() { return solverDef; },
    get cases() { return cases; },
    get sweep() { return sweep; },
    get stimulus() { return stimulus; },
    setState: setState,
    applyPreset: applyPreset,
    play: play,
    pause: pause,
    reset: reset,
    stepOnce: stepOnce,
    samples: samples,
    series: series,
    live: live,
    runLive: runLive,
    ladder: ladder,
    perf: perf,
    roundTrip: roundTrip,
    errorCsv: errorCsv,
    sampleCsv: sampleCsv,
    stimulusCsv: stimulusCsv,
    sampleRows: sampleCsv,
    compareRows: compareRows,
    formulaHtml: formulaHtml,
    tableNoteHtml: tableNoteHtml,
    stimulusWithSeed: stimulusWithSeed,
    precision: precision,
    median: median,
    waveGeo: waveGeo,
    kclGeo: kclGeo
  };
  window.__sim = sim;

  /* ---------------- 启动 ---------------- */
  function bootFromUrl() {
    var sp;
    try { sp = new URLSearchParams(location.search); } catch (e) { return; }
    var bad = [];
    function num(key, lo, hi, strictLo, dflt) {
      if (!sp.has(key)) return dflt;
      var raw = sp.get(key);
      if (raw === null || raw.trim() === '') { bad.push(key + '=' + raw + ' 不是数字，已回默认'); return dflt; }
      var v = Number(raw);
      if (!isFinite(v)) { bad.push(key + '=' + raw + ' 不是数字，已回默认'); return dflt; }
      if (v > hi || v < lo || (strictLo && v <= lo)) { bad.push(key + '=' + raw + ' 超出范围，已回默认'); return dflt; }
      return v;
    }
    state.r_ohm = num('r', 0, 1e6, true, 1000);
    state.c_uf = num('c', 0, 10, true, 1);
    state.l_mh = num('l', 0, 1000, false, 0);
    state.vsrc_v = num('v', 0, 50, true, 5);
    state.scale = num('scale', 0.25, 4, false, 1);
    if (sp.has('method')) {
      var mt = sp.get('method');
      if (mt === 'be' || mt === 'trapezoidal') state.method = mt;
      else bad.push('method=' + mt + ' 未知积分方法，已回默认');
    }
    if (sp.has('src')) {
      var st = sp.get('src');
      if (st === 'step' || st === 'pulse' || st === 'pl') state.srcType = st;
      else bad.push('src=' + st + ' 未知激励类型，已回默认');
    }
    notices = bad;
  }

  function wire() {
    var ev = function (id, name, fn) { var el = $(id); if (el) el.addEventListener(name, fn); };
    ev('sl-r', 'input', function () { setState({ r_ohm: Number(this.value) }); });
    ev('sl-c', 'input', function () { setState({ c_uf: Number(this.value) }); });
    ev('sl-l', 'input', function () { setState({ l_mh: Number(this.value) }); });
    ev('sl-v', 'input', function () { setState({ vsrc_v: Number(this.value) }); });
    ev('sel-method', 'change', function () { setState({ method: this.value }); });
    ev('sel-src', 'change', function () { setState({ srcType: this.value }); });
    ev('btn-play', 'click', play);
    ev('btn-pause', 'click', pause);
    ev('btn-reset', 'click', reset);
    ev('btn-step', 'click', stepOnce);
    ev('preset-rc', 'click', function () { applyPreset('rc'); });
    ev('preset-rl', 'click', function () { applyPreset('rl'); });
    ev('preset-rlc', 'click', function () { applyPreset('rlc'); });
    ev('btn-export-table', 'click', function () { download('error_table.csv', errorCsv()); });
    ev('btn-export-samples', 'click', function () { download('samples.csv', sampleCsv()); });
    ev('btn-export-stimulus', 'click', function () { download('stimulus.csv', stimulusCsv()); });
  }

  function fetchText(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('bad');
      return r.text();
    }).catch(function () { return ''; });
  }

  function loadAll() {
    return Promise.all([
      fetchText('/cases.csv'), fetchText('/sweep.csv'),
      fetchText('/stimulus.csv'), fetchText('/solver.json')
    ]).then(function (res) {
      try {
        if (res[0]) cases = buildCases(parseCsv(res[0]));
        if (res[1]) sweep = buildSweep(parseCsv(res[1]));
        if (res[2]) stimulus = buildStimulus(parseCsv(res[2]));
        if (res[3]) { try { solverDef = JSON.parse(res[3]) || {}; } catch (e) { solverDef = {}; } }
      } catch (e) { /* 素材解析失败不致命，保持默认 */ }
      if (solverDef.dt_s === undefined) {
        solverDef = solverDef || {};
        solverDef.dt_s = DT;
      }
      recompute();
      writeUrl();
      requestAnimationFrame(function () {
        updateWave();
        ready = true;
      });
    });
  }

  bootFromUrl();
  wire();
  syncHint();
  loadAll();
})();
