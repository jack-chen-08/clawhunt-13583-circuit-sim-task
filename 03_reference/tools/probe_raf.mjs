import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent('<canvas id="c" width="960" height="540"></canvas>');
const n = await p.evaluate(() => new Promise((res) => {
  let k = 0; const t0 = performance.now();
  const tick = () => { k++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(k); };
  requestAnimationFrame(tick);
}));
console.log('bare rAF per second (default args):', n);

const b2 = await chromium.launch({ args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const p2 = await b2.newPage();
await p2.setContent('<canvas id="c" width="960" height="540"></canvas>');
const n2 = await p2.evaluate(() => new Promise((res) => {
  let k = 0; const t0 = performance.now();
  const tick = () => { k++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(k); };
  requestAnimationFrame(tick);
}));
console.log('bare rAF per second (unlocked):', n2);
await b.close(); await b2.close();
