/**
 * probe_state.mjs —— 对任一静态站点做「契约探针」：判断是否具备 18 条用例依赖的运行时契约。
 *
 * 用法：node tools/probe_state.mjs <url> [--json]
 * 输出 JSON：{ url, http_status, contracts{...}, ready, canvas_ink_pixels, page_errors }
 *
 * 它查的是 18 条 Playwright 用例的公共前置（window.__sim 上的方法与 DOM 骨架）：
 * 任一项缺失即视为「该状态未提供可判定实现」，18 条用例对它只能判 blocked（不可判），不能判 pass。
 */
import { chromium } from 'playwright'

const url = process.argv[2]
if (!url) { console.error('usage: node tools/probe_state.mjs <url>'); process.exit(2) }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

let httpStatus = 0
try {
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 })
  httpStatus = resp ? resp.status() : 0
} catch {
  httpStatus = -1
}

const contracts = await page.evaluate(() => {
  const s = window.__sim
  const has = (k) => !!(s && typeof s[k] === 'function')
  return {
    exists: !!s,
    ready: !!(s && s.ready === true),
    setState: has('setState'),
    applyPreset: has('applyPreset'),
    play: has('play'),
    pause: has('pause'),
    stepOnce: has('stepOnce'),
    reset: has('reset'),
    samples: has('samples'),
    series: has('series'),
    runLive: has('runLive'),
    ladder: has('ladder'),
    perf: has('perf'),
    roundTrip: has('roundTrip'),
    errorCsv: has('errorCsv'),
    sampleCsv: has('sampleCsv'),
    stimulusCsv: has('stimulusCsv'),
    sampleRows: has('sampleRows'),
    compareRows: has('compareRows'),
    formulaHtml: has('formulaHtml'),
    tableNoteHtml: has('tableNoteHtml'),
    stimulusWithSeed: has('stimulusWithSeed'),
    precision: has('precision'),
    waveGeo: has('waveGeo'),
    kclGeo: has('kclGeo'),
    dom: {
      panel: !!document.querySelector('#panel'),
      canvas: !!document.querySelector('canvas'),
      errorTableBody: !!document.querySelector('#errtable-body'),
      compareBody: !!document.querySelector('#compare-body'),
    },
  }
}).catch(() => ({ exists: false, dom: {} }))

const keyCount = Object.keys(contracts).filter((k) => k !== 'dom' && contracts[k]).length
const ready = !!(contracts.exists && contracts.ready)

const ink = await page.evaluate(() => {
  const c = document.querySelector('canvas')
  if (!c) return 0
  try {
    const ctx = c.getContext('2d')
    if (!ctx) return 0
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4 * 997) {
      if (d[i + 3] > 0 && (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250)) n++
    }
    return n
  } catch { return 0 }
}).catch(() => 0)

await browser.close()
const out = {
  url,
  http_status: httpStatus,
  contracts,
  contract_keys_present: keyCount,
  ready,
  canvas_ink_pixels: ink,
  page_errors: errors.slice(0, 5),
}
console.log(JSON.stringify(out, null, 2))
