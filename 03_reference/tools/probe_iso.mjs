import { chromium } from 'playwright';

async function run(disable, label) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1:4173/index.html');
  await p.waitForFunction(() => window.__sim?.ready === true);
  if (disable.length) {
    await p.evaluate((names) => {
      for (const n of names) {
        const o = CanvasRenderingContext2D.prototype[n];
        CanvasRenderingContext2D.prototype[n] = function () { return undefined; };
        void o;
      }
    }, disable);
  }
  await p.evaluate(() => {
    window.__ts = [];
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => orig((ts) => { window.__ts.push(ts); fn(ts); });
  });
  await p.click('#btn-play');
  await p.waitForTimeout(1500);
  await p.click('#btn-pause');
  const ts = await p.evaluate(() => window.__ts);
  const d = [];
  for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
  d.sort((a, c) => a - c);
  const med = d[Math.floor(d.length / 2)];
  console.log(label, 'frames', ts.length, 'median interval', med?.toFixed(1), 'ms =>', (1000 / med).toFixed(1), 'fps');
  await b.close();
}

await run([], 'baseline');
await run(['fillText'], 'no fillText');
await run(['stroke'], 'no stroke');
await run(['fillRect'], 'no fillRect');
