import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);

await p.evaluate(() => {
  window.__cb = [];
  const orig = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => orig((ts) => {
    const t0 = performance.now();
    fn(ts);
    window.__cb.push(+(performance.now() - t0).toFixed(2));
  });
});
await p.click('#btn-play');
await p.waitForTimeout(1500);
await p.click('#btn-pause');
const cb = await p.evaluate(() => window.__cb);
const sorted = [...cb].sort((a, b) => a - b);
console.log('frames', cb.length, 'median cb ms', sorted[Math.floor(sorted.length / 2)], 'max', sorted[sorted.length - 1]);
console.log('first 12', cb.slice(0, 12).join(' '));
await b.close();
