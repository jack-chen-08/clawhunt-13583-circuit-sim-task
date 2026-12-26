import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);

const res = await p.evaluate(() => {
  const wave = document.getElementById('wave');
  const kcl = document.getElementById('kcl');
  const wctx = wave.getContext('2d');
  const kctx = kcl.getContext('2d');
  const out = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    window.__sim.stepOnce();
    const t1 = performance.now();
    wctx.getImageData(0, 0, 1, 1);
    const t2 = performance.now();
    kctx.getImageData(0, 0, 1, 1);
    const t3 = performance.now();
    out.push({ js: +(t1 - t0).toFixed(2), flushWave: +(t2 - t1).toFixed(2), flushKcl: +(t3 - t2).toFixed(2) });
  }
  return out;
});
console.log(JSON.stringify(res));
await b.close();
