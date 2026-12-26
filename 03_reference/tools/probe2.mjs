// 临时探针 2：精度复核 / 播放帧率 / 画布像素 / 原理图文本
import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
p.on('console', (m) => { if (m.type() === 'error') logs.push('ERR ' + m.text()); });
p.on('pageerror', (e) => logs.push('PAGEERR ' + String(e)));
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);

const prec = await p.evaluate(() => window.__sim.precision());
console.log('--- precision (12 cases) ---');
for (const r of prec) console.log(r.case_id, r.topology, 'n=' + r.n, 'maxRel=' + r.maxRel.toExponential(3), 'maxRes=' + r.maxRes.toExponential(3));
console.log('worst maxRel', Math.max(...prec.map((r) => r.maxRel)).toExponential(3));
console.log('worst maxRes', Math.max(...prec.map((r) => r.maxRes)).toExponential(3));

// 播放 1.5s 采帧率
await p.click('#btn-play');
await p.waitForTimeout(1500);
const during = await p.evaluate(() => ({ n: window.__sim.live ? 1 : 0, played: window.__sim.playedIndex, fps: window.__sim.perf() }));
await p.click('#btn-pause');
console.log('--- play ---', JSON.stringify(during));
console.log('read-fps text:', await p.textContent('#read-fps'));

// 像素
const px = await p.evaluate(() => {
  const out = {};
  for (const id of ['wave', 'kcl']) {
    const c = document.getElementById(id);
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const map = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2];
      map.set(k, (map.get(k) || 0) + 1);
    }
    out[id] = { w: c.width, h: c.height, distinct: map.size, top: [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7) };
  }
  return out;
});
console.log('--- pixels ---', JSON.stringify(px, null, 1));

// 穿越点红点核查
const dotInfo = await p.evaluate(() => {
  const c = document.getElementById('wave');
  const g = window.__sim.waveGeo();
  const fit = window.__sim.snap.tau.fit;
  const x = g.box.left + ((fit.tau * 1e3) / 6) * (g.box.right - g.box.left);
  const y = g.box.bottom - (fit.threshold / g.yMax) * (g.box.bottom - g.box.top);
  const ctx = c.getContext('2d');
  const R = 6;
  const d = ctx.getImageData(Math.round(x) - R, Math.round(y) - R, 2 * R + 1, 2 * R + 1).data;
  let red = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 170 && d[i + 1] < 110 && d[i + 2] < 110) red++;
  return { x, y, redInWindow: red };
});
console.log('--- dot ---', JSON.stringify(dotInfo));
console.log('--- markers/errors ---', JSON.stringify(logs));
await b.close();
