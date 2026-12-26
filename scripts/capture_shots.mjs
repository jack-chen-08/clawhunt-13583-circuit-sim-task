/**
 * capture_shots.mjs —— 目检用的实拍截图（V2 波形观感、V6 误差表观感）与两档视口验收图。
 *
 * 自己拉起 vite preview（4173，strictPort），拍完即关：
 *   evidence/screenshots/1280x800_full.png    1280×800 整屏（AC2 第一档）
 *   evidence/screenshots/768x1024_full.png    768×1024 整屏（AC2 第二档，面板应堆到画布上方）
 *   evidence/screenshots/1280_wave.png        波形区（V2 目检）
 *   evidence/screenshots/1280_table.png       误差表区（V6 目检）
 *   evidence/screenshots/shots.json           每张图的尺寸与关键数值（读数、行数、横向滚动量）
 *
 * 用法：HOME=/home/ubuntuuser node scripts/capture_shots.mjs
 * 注意：playwright 装在 03_reference/node_modules 里，本脚本在 scripts/ 下，故用 createRequire 指过去解析。
 */
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PKG = path.dirname(HERE)
const REF = path.join(PKG, '03_reference')
const OUT = path.join(PKG, 'evidence', 'screenshots')
mkdirSync(OUT, { recursive: true })

const require = createRequire(path.join(REF, 'package.json'))
const { chromium } = require('playwright')

const base = 'http://127.0.0.1:4173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 端口 4173 若被残留的 vite preview 占着，起不来还会拍到旧 dist，先硬查再起
const portBusy = () =>
  new Promise((res) => {
    const s = net.connect(4173, '127.0.0.1')
    s.on('connect', () => { s.destroy(); res(true) })
    s.on('error', () => res(false))
  })
if (await portBusy()) {
  console.error('端口 4173 已被占用（残留 vite preview 会服务旧 dist，拍到的不是当前构建）；先 kill 掉再跑')
  process.exit(1)
}

// detached: 让 vite 自成进程组，退出时整组 SIGKILL —— 脚本中途报错也不会留残留服务
const srv = spawn('./node_modules/.bin/vite', ['preview', '--port', '4173', '--strictPort'], {
  cwd: REF, stdio: 'ignore', detached: true,
})
const killSrv = () => { try { process.kill(-srv.pid, 'SIGKILL') } catch {} }
const bail = (e) => { console.error(e); killSrv(); process.exit(1) }
process.on('exit', killSrv)
process.on('uncaughtException', bail)
process.on('unhandledRejection', bail)

async function waitUp(tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(base)
      if (r.ok) return true
    } catch {}
    await sleep(250)
  }
  return false
}

const up = await waitUp(60)
if (!up) { console.error('vite preview 起不来（4173）'); killSrv(); process.exit(1) }

const browser = await chromium.launch()
const shots = {}

async function shot(name, viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(base, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__sim && window.__sim.ready === true, { timeout: 20000 })
  // 跑到满量程，让波形与误差表都是实拍结果
  // 契约里没有 run()：用 setState + stepOnce 推到满量程（100 个采样点，单步 24 步），
  // 与 UI 上点「单步」的路径完全一致，不依赖 rAF 帧率。
  await page.evaluate(() => {
    const s = window.__sim
    s.setState({ r_ohm: 1000, c_uf: 1.0, l_mh: 0, vsrc_v: 5.0 })
    for (let i = 0; i < 100; i++) s.stepOnce()
  })
  await page.waitForTimeout(1200)
  const file = path.join(OUT, name)
  if (opts.selector) {
    const el = await page.$(opts.selector)
    if (!el) throw new Error('找不到选择器 ' + opts.selector)
    await el.screenshot({ path: file })
  } else {
    await page.screenshot({ path: file, fullPage: false })
  }
  const m = await page.evaluate(() => {
    const de = document.documentElement
    return {
      readouts: Array.from(document.querySelectorAll('#readouts .ro-v')).map((e) => e.textContent.trim()).slice(0, 8),
      tableRows: document.querySelectorAll('#errtable-body tr').length,
      compareRows: document.querySelectorAll('#compare-body tr').length,
      scrollW: de.scrollWidth, clientW: de.clientWidth,
      horizontalOverflow: de.scrollWidth > de.clientWidth + 1,
      panelBox: (() => { const p = document.querySelector('#panel'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } })(),
      canvasBox: (() => { const c = document.querySelector('canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } })(),
    }
  })
  m.errors = errs.slice(0, 3)
  shots[name] = { viewport, ...m }
  await ctx.close()
  console.log('shot', name, JSON.stringify(m).slice(0, 220))
}

await shot('1280x800_full.png', { width: 1280, height: 800 })
await shot('768x1024_full.png', { width: 768, height: 1024 })
await shot('1280_wave.png', { width: 1280, height: 800 }, { selector: 'canvas' })
await shot('1280_table.png', { width: 1280, height: 800 }, { selector: '#errtable-body' })

await browser.close()
killSrv()
writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify({ base, shots }, null, 2) + '\n')
console.log('WROTE', path.join(OUT, 'shots.json'))
