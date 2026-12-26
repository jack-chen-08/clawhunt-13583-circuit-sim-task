import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);

const ids = ['read-tau', 'read-vss', 'read-mp', 'read-tp', 'read-i0', 'read-thr', 'read-kcl', 'read-steps', 'read-fps'];
const readAll = async () => {
  const o = {};
  for (const id of ids) o[id] = (await p.textContent('#' + id)).trim();
  return o;
};
for (const [btn, name] of [['#preset-rc', 'rc'], ['#preset-rl', 'rl'], ['#preset-rlc', 'rlc']]) {
  await p.click(btn);
  await p.waitForTimeout(300);
  const o = await readAll();
  const st = await p.evaluate(() => ({
    state: window.__sim.state,
    topo: window.__sim.snap.topology,
    marker: document.getElementById('tau-marker').hidden ? null : document.getElementById('tau-marker-text').textContent,
    schemaLen: document.getElementById('schematic').innerHTML.length,
    schemaText: document.getElementById('schematic').innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300),
    formula: document.getElementById('formula').textContent.replace(/\s+/g, ' ').trim().slice(0, 200),
    compare: [...document.querySelectorAll('#compare-body tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim())),
  }));
  console.log('=== ' + name + ' ===');
  console.log(JSON.stringify(o));
  console.log(JSON.stringify(st, null, 1));
}
await b.close();
