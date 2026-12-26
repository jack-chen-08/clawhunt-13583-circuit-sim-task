import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);
const out = {};
for (const preset of ['rc', 'rl', 'rlc']) {
  await p.evaluate((n) => window.__sim.applyPreset(n), preset);
  await p.waitForTimeout(200);
  out[preset] = await p.evaluate(() => {
    const ids = ['read-tau', 'read-vss', 'read-mp', 'read-tp', 'read-i0', 'read-thr', 'read-kcl', 'read-steps', 'read-fps'];
    const r = {};
    for (const id of ids) r[id] = document.getElementById(id).textContent.trim();
    r.cmp = [...document.querySelectorAll('#compare-body tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim()));
    r.formula = document.getElementById('formula').textContent.replace(/\s+/g, ' ').slice(0, 260);
    r.tau = window.__sim.snap.tau;
    r.state = window.__sim.state;
    return r;
  });
}
const rt = await p.evaluate(() => window.__sim.roundTrip());
const cmp = await p.evaluate(() => window.__sim.compareRows());
const ladder = await p.evaluate(() => window.__sim.ladder());
const prec = await p.evaluate(() => window.__sim.precision());
const perf = await p.evaluate(() => window.__sim.perf());
console.log(JSON.stringify({ rc: out.rc, rl: out.rl, rlc: out.rlc, rt, cmp, ladder: { trap: ladder.trap.map((x) => [x.ratio, x.order]), be: ladder.be.map((x) => [x.ratio, x.order]) }, prec, perf }, null, 1));
await b.close();
