import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);

const res = await p.evaluate(async () => {
  const acc = {};
  const wrap = (proto, name) => {
    const orig = proto[name];
    proto[name] = function (...a) {
      const t0 = performance.now();
      const r = orig.apply(this, a);
      const d = performance.now() - t0;
      acc[name] = (acc[name] || 0) + d;
      acc['#' + name] = (acc['#' + name] || 0) + 1;
      return r;
    };
  };
  const P = CanvasRenderingContext2D.prototype;
  ['fillText', 'stroke', 'fill', 'arc', 'clearRect', 'fillRect', 'beginPath', 'setLineDash', 'save', 'restore'].forEach((n) => wrap(P, n));

  // 单次 draw 计时：通过 stepOnce 触发 draw()
  const t0 = performance.now();
  window.__sim.stepOnce();
  const total = performance.now() - t0;
  return { total, acc };
});
console.log(JSON.stringify(res, null, 1));
await b.close();
