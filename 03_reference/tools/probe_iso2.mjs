import { chromium } from 'playwright';

async function run(mode, label) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://127.0.0.1:4173/index.html');
  await p.waitForFunction(() => window.__sim?.ready === true);
  await p.evaluate((m) => {
    if (m === 'notext') {
      const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
      Object.defineProperty(Node.prototype, 'textContent', { get: d.get, set() {} });
    }
    if (m === 'notick') {
      // 只推进不重绘：把 draw 的两块画布从 DOM 中摘掉引用（改 id 无效，改为断开 ctx）
      const c = document.getElementById('wave');
      c.width = 1; c.height = 1;
      const k = document.getElementById('kcl');
      k.width = 1; k.height = 1;
    }
    window.__ts = [];
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => orig((ts) => { window.__ts.push(ts); fn(ts); });
  }, mode);
  await p.click('#btn-play');
  await p.waitForTimeout(1500);
  await p.click('#btn-pause');
  const ts = await p.evaluate(() => window.__ts);
  const d = [];
  for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
  d.sort((a, c) => a - c);
  const med = d[Math.floor(d.length / 2)];
  console.log(label, 'frames', ts.length, 'median interval', med?.toFixed(1), '=>', (1000 / med).toFixed(1), 'fps');
  await b.close();
}
await run('none', 'baseline');
await run('notext', 'textContent writes disabled');
await run('notick', 'canvases 1x1');
