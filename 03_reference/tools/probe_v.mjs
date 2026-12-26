import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);
const out = await p.evaluate(() => {
  const s = window.__sim.snap;
  return {
    probe: s.probe,
    n: s.samples[0].v.length,
    s0: s.samples[0],
    s1: s.samples[1],
    s99: s.samples[99],
    maxRes: s.maxRes,
    topo: s.topology,
  };
});
console.log(JSON.stringify(out).slice(0, 1400));
// RLC
const rlc = await p.evaluate(() => {
  window.__sim.setState({ l_mh: 100, r_ohm: 400 });
  const s = window.__sim.snap;
  return { topo: s.topology, probe: s.probe, n: s.samples[0].v.length, s0: s.samples[0], s99: s.samples[99], maxRes: s.maxRes };
});
console.log(JSON.stringify(rlc).slice(0, 1400));
await b.close();
