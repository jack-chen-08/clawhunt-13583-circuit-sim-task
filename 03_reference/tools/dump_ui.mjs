// 临时探针：把界面读数 / 闭式对照表 / 公式 / 提示文案 / 导出 CSV 头 / 阶次 ladder 的**实际字符串**打出来，
// 供编写断言时对齐文案（写完断言就删）。
import { chromium } from 'playwright';

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push('ERR ' + m.text()); });
p.on('pageerror', (e) => errs.push('PAGEERR ' + String(e)));
await p.goto('http://127.0.0.1:4173/index.html');
await p.waitForFunction(() => window.__sim?.ready === true);
await p.waitForTimeout(200);

const out = {};

// 1) RC 预设下的读数与对照表
const ids = ['read-tau', 'read-vss', 'read-mp', 'read-tp', 'read-i0', 'read-thr', 'read-kcl', 'read-steps', 'read-fps'];
out.rc_readouts = {};
for (const id of ids) out.rc_readouts[id] = ((await p.textContent('#' + id)) ?? '').trim();
out.rc_compare = await p.evaluate(() => window.__sim.compareRows());
out.rc_formula = (await p.evaluate(() => window.__sim.formulaHtml())).replace(/\s+/g, ' ').slice(0, 900);
out.rc_rows_dom = await p.locator('#errtable-body tr').count();
out.rc_table = await p.evaluate(() => window.__sim.table.slice(0, 2));
out.rc_table_len = await p.evaluate(() => window.__sim.table.length);
out.errtable_first_row_html = (await p.locator('#errtable-body tr').first().innerText()).replace(/\s+/g, '|');
out.errtable_fail = (await p.locator('#errtable-fail').innerText()).trim();

// 2) ladder
const lad = await p.evaluate(() => window.__sim.ladder());
out.ladder = {
  trap: lad.trap.map((x) => ({ h: x.h, ratio: x.ratio, vNum: x.vNum, vExact: x.vExact, err: x.err, order: x.order })),
  be: lad.be.map((x) => ({ h: x.h, ratio: x.ratio, err: x.err, order: x.order })),
};

// 3) roundTrip + csv 头
out.roundTrip = await p.evaluate(() => window.__sim.roundTrip());
const ecsv = await p.evaluate(() => window.__sim.errorCsv());
out.errorCsv_head = JSON.stringify(ecsv.split('\n').slice(0, 3));
out.errorCsv_lines = ecsv.split('\n').length;
out.errorCsv_crlf = ecsv.includes('\r');
const scsv = await p.evaluate(() => window.__sim.sampleCsv());
out.sampleCsv_head = JSON.stringify(scsv.split('\n').slice(0, 2));
out.sampleCsv_lines = scsv.split('\n').length;
const icsv = await p.evaluate(() => window.__sim.stimulusCsv());
out.stimulusCsv_head = JSON.stringify(icsv.split('\n').slice(0, 2));
out.stimulusCsv_lines = icsv.split('\n').length;

// 4) 种子激励
out.seed_a = await p.evaluate(() => window.__sim.stimulusWithSeed(20261224).slice(0, 5));
out.seed_b = await p.evaluate(() => window.__sim.stimulusWithSeed(20261224).slice(0, 5));
out.seed_c = await p.evaluate(() => window.__sim.stimulusWithSeed(1234).slice(0, 5));
out.solver_seed = await p.evaluate(() => window.__sim.solver.seed);

// 5) RLC 预设
await p.click('#preset-rlc');
await p.waitForTimeout(250);
out.rlc_readouts = {};
for (const id of ids) out.rlc_readouts[id] = ((await p.textContent('#' + id)) ?? '').trim();
out.rlc_compare = await p.evaluate(() => window.__sim.compareRows());
out.rlc_formula = (await p.evaluate(() => window.__sim.formulaHtml())).replace(/\s+/g, ' ').slice(0, 700);
out.rlc_state = await p.evaluate(() => window.__sim.state);

// 6) RL 预设
await p.click('#preset-rl');
await p.waitForTimeout(250);
out.rl_readouts = {};
for (const id of ids) out.rl_readouts[id] = ((await p.textContent('#' + id)) ?? '').trim();
out.rl_compare = await p.evaluate(() => window.__sim.compareRows());

// 7) 非法输入
await p.click('#preset-rc');
await p.waitForTimeout(200);
const bad = await p.evaluate(() => {
  const r = window.__sim.setState({ r_ohm: 0 });
  return { ret: r, notices: window.__sim.notices, state: window.__sim.state, hint: document.getElementById('hint').textContent };
});
out.bad_r0 = bad;
const badc = await p.evaluate(() => {
  const r = window.__sim.setState({ c_uf: 0, l_mh: 0 });
  return { ret: r, notices: window.__sim.notices };
});
out.bad_c0l0 = badc;

// 8) 地址栏
out.url_after_change = p.url();
out.perf = await p.evaluate(() => window.__sim.perf());

// 9) precision 摘要
const prec = await p.evaluate(() => window.__sim.precision());
out.precision_worst = {
  n: prec.length,
  maxRel: Math.max(...prec.map((r) => r.maxRel)),
  maxRes: Math.max(...prec.map((r) => r.maxRes)),
  ids: prec.map((r) => r.case_id + ':' + r.topology),
};

// 10) F1 即时重算耗时
out.f1_ms = await p.evaluate(() => {
  const el = document.getElementById('sl-r');
  const t0 = performance.now();
  el.value = '1500';
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return performance.now() - t0;
});
out.after_r1500 = {
  tau: ((await p.textContent('#read-tau')) ?? '').trim(),
  vss: ((await p.textContent('#read-vss')) ?? '').trim(),
  state: await p.evaluate(() => window.__sim.state),
};

out.errs = errs;
console.log(JSON.stringify(out, null, 1));
await b.close();
