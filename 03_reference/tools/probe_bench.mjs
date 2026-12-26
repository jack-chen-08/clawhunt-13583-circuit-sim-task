import { chromium } from 'playwright';

async function bench(args, label, drawFn) {
  const b = await chromium.launch({ args });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.setContent(`<canvas id="c" width="960" height="540" style="width:960px;height:540px"></canvas>
    <canvas id="k" width="960" height="170" style="width:960px;height:170px"></canvas>`);
  const n = await p.evaluate((drawSrc) => new Promise((res) => {
    const c = document.getElementById('c');
    const k = document.getElementById('k');
    const ctx = c.getContext('2d');
    const kctx = k.getContext('2d');
    const draw = new Function('ctx', 'kctx', drawSrc);
    let cnt = 0; const t0 = performance.now();
    const tick = () => {
      draw(ctx, kctx);
      cnt++;
      if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(cnt);
    };
    requestAnimationFrame(tick);
  }), drawFn);
  console.log(label, 'raf/s =', n);
  await b.close();
}

const full = `
  ctx.fillStyle = '#fbf6ec'; ctx.fillRect(0, 0, 960, 540);
  ctx.strokeStyle = '#e6dcc6'; ctx.lineWidth = 1; ctx.beginPath();
  for (let i = 0; i < 13; i++) { ctx.moveTo(64 + i * 72, 28); ctx.lineTo(64 + i * 72, 492); }
  ctx.stroke();
  ctx.strokeStyle = '#1f6fd0'; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i < 100; i++) { const x = 64 + i * 8.7; const y = 492 - 460 * (1 - Math.exp(-i / 30)); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  ctx.stroke();
  kctx.fillStyle = '#fbf6ec'; kctx.fillRect(0, 0, 960, 170);
  kctx.strokeStyle = '#1f6fd0'; kctx.beginPath();
  for (let i = 0; i < 100; i++) { const x = 96 + i * 8.4; const y = 100 - (i % 17); if (i === 0) kctx.moveTo(x, y); else kctx.lineTo(x, y); }
  kctx.stroke();
`;
const light = `
  ctx.fillStyle = '#fbf6ec'; ctx.fillRect(0, 0, 960, 540);
  ctx.strokeStyle = '#1f6fd0'; ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(64, 492); ctx.lineTo(936, 28);
  ctx.stroke();
`;
await bench([], 'default / full-canvas-draw', full);
await bench([], 'default / light-draw', light);
await bench(['--disable-gpu-vsync', '--disable-frame-rate-limit'], 'unlocked / full-canvas-draw', full);
