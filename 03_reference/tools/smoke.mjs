import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage();
const logs = [];
p.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
p.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await p.goto('http://127.0.0.1:4173/index.html');
try {
  await p.waitForFunction(() => window.__sim && window.__sim.ready, null, { timeout: 15000 });
} catch (e) {
  console.log('READY TIMEOUT', e.message);
}
const out = await p.evaluate(() => {
  const s = window.__sim;
  if (!s) return { err: 'no __sim' };
  const snap = s.snap;
  return {
    state: s.state,
    topology: snap.topology,
    probe: snap.probe,
    nSamples: snap.samples.length,
    nSeries: snap.series.length,
    tau: { enabled: snap.tau.enabled, truth: snap.tau.truth, fit: snap.tau.fit, rel: snap.tau.relErrFit },
    closed: snap.closed,
    peak: snap.peak,
    i0: snap.i0,
    maxRes: snap.maxRes,
    lastSample: snap.samples[snap.samples.length - 1],
    firstSample: snap.samples[0],
    tableLen: s.table.length,
    table0: s.table[0],
    tableFail: s.table.filter((r) => !r.pass).length,
    compare: s.compareRows(),
    readTau: document.getElementById('read-tau')?.textContent,
    readVss: document.getElementById('read-vss')?.textContent,
    readMp: document.getElementById('read-mp')?.textContent,
    readTp: document.getElementById('read-tp')?.textContent,
    readI0: document.getElementById('read-i0')?.textContent,
    readThr: document.getElementById('read-thr')?.textContent,
    readKcl: document.getElementById('read-kcl')?.textContent,
    readSteps: document.getElementById('read-steps')?.textContent,
    marker: document.getElementById('tau-marker')?.textContent,
    errRows: document.querySelectorAll('#errtable-body tr').length,
    cmpRows: document.querySelectorAll('#compare-body tr').length,
    formula: document.getElementById('formula')?.textContent?.slice(0, 200),
    hint: document.getElementById('hint')?.textContent,
  };
});
console.log(JSON.stringify(out, null, 1));
console.log('--- logs ---');
console.log(logs.join('\n'));
await b.close();
