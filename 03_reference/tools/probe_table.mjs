import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);
const t = await p.evaluate(() => {
  const rows = window.__sim.table;
  return {
    n: rows.length,
    rows: rows.map((r) => ({ row: r.row, r: r.r_ohm, c: r.c_uf, l: r.l_mh, tauClosed: r.tauClosed, tauFit: r.tauFit, rel: r.relErr, pass: r.pass })),
    html: [...document.querySelectorAll('#errtable-body tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim())),
    note: document.getElementById('errtable-note').textContent,
    fail: document.getElementById('errtable-fail').textContent,
  };
});
console.log(t.n, t.fail);
console.log(t.note);
for (const r of t.rows) console.log(String(r.row).padStart(3), r.r, r.c, r.l, 'closed=' + r.tauClosed, 'fit=' + r.tauFit, 'rel=' + r.rel?.toExponential?.(3), r.pass ? 'PASS' : 'FAIL');
console.log(JSON.stringify(t.html.slice(0, 3)));
await b.close();
