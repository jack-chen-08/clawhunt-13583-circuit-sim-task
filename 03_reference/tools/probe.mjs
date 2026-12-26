import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage();
const logs = [];
p.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
p.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim && window.__sim.ready, null, { timeout: 15000 });

const out = await p.evaluate(() => {
  const S = window.__sim;
  const r = {};
  r.readouts = {
    tau: document.getElementById('read-tau').textContent,
    vss: document.getElementById('read-vss').textContent,
    thr: document.getElementById('read-thr').textContent,
    i0: document.getElementById('read-i0').textContent,
    kcl: document.getElementById('read-kcl').textContent,
    steps: document.getElementById('read-steps').textContent,
    marker: document.getElementById('tau-marker-text').textContent,
    markerHidden: document.getElementById('tau-marker').hidden,
  };
  r.tauFit = S.snap.tau.fit;
  r.tauRel = S.snap.tau.relErrFit;
  r.tauNearest = S.snap.tau.nearest;
  r.tauNearestRel = S.snap.tau.relErrNearest;
  // 缩放四档
  r.scales = [0.25, 0.5, 1, 2].map((sc) => {
    const L = S.runLive(sc);
    return { sc, steps: L.steps, frames: L.frames, budget0: L.budgetFirst, dropped: L.totalDropped, n: L.samples.length, tEnd: L.samples[L.samples.length - 1].t };
  });
  // 阶梯阶
  const lad = S.ladder();
  r.ladderTrap = lad.trap.map((x) => ({ h: x.h, err: x.err, order: x.order }));
  r.ladderBe = lad.be.map((x) => ({ h: x.h, err: x.err, order: x.order }));
  // 性能
  r.perf = S.perf();
  // 往返
  r.roundTrip = S.roundTrip();
  // 误差表
  r.table = S.table.map((x) => ({ row: x.row, r: x.r_ohm, tauC: x.tauClosed, tauF: x.tauFit, rel: x.relErr, pass: x.pass }));
  // CSV
  const ecsv = S.errorCsv();
  r.errCsvLines = ecsv.split('\n').length;
  r.errCsvHead = ecsv.split('\n').slice(0, 3);
  r.errCsvTail = ecsv.trimEnd().split('\n').slice(-1)[0];
  r.errCsvEndsLF = ecsv.endsWith('\n');
  const scsv = S.sampleCsv();
  r.sampleCsvHead = scsv.split('\n').slice(0, 2);
  r.sampleCsvLines = scsv.split('\n').length;
  const stcsv = S.stimulusCsv();
  r.stimCsvLines = stcsv.split('\n').length;
  r.stimCsvHead = stcsv.split('\n').slice(0, 3);
  // 激励生成器一致性
  const g = S.stimulusWithSeed(20261224);
  const csvVals = S.stimulus.vIn;
  r.stimGenLen = g.length;
  r.stimGenMatch = g.every((v, i) => v === csvVals[i]);
  r.stimGenDiffIdx = g.findIndex((v, i) => v !== csvVals[i]);
  r.stimGenDiffVals = r.stimGenDiffIdx >= 0 ? [g[r.stimGenDiffIdx], csvVals[r.stimGenDiffIdx]] : null;
  const g2 = S.stimulusWithSeed(1);
  r.stimSeed1Diff = g2.filter((v, i) => v !== g[i]).length;
  // 三预设的读数/拓扑
  r.presets = {};
  for (const n of ['rc', 'rl', 'rlc']) {
    S.applyPreset(n);
    r.presets[n] = {
      topo: S.snap.topology,
      probe: S.snap.probe,
      tau: document.getElementById('read-tau').textContent,
      vss: document.getElementById('read-vss').textContent,
      mp: document.getElementById('read-mp').textContent,
      tp: document.getElementById('read-tp').textContent,
      i0: document.getElementById('read-i0').textContent,
      kcl: document.getElementById('read-kcl').textContent,
      peak: S.snap.peak,
      closedTau: S.snap.closed.tau,
      vssNum: S.snap.closed.vss,
      nSamples: S.snap.samples.length,
      maxRes: S.snap.maxRes,
      schem: document.getElementById('schematic').innerHTML.length,
      formula: document.getElementById('formula').textContent.slice(0, 120),
      markerHidden: document.getElementById('tau-marker').hidden,
    };
  }
  // 精度：12 例 cases
  r.cases = S.cases.rows?.map((c) => c) ?? S.cases;
  return r;
});
console.log(JSON.stringify(out, null, 1).slice(0, 12000));
console.log('--- logs ---');
console.log(logs.join('\n').slice(0, 3000));
await b.close();
