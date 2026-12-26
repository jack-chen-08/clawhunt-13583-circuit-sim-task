/**
 * check_requirement_map.ts —— 机械校验「需求 ↔ 断言」双向覆盖（标书 4.4 的口径）。
 *
 * 断言：
 *   1. docs/REQUIREMENT_MAP.md 里需求行恰好 20 行，编号 R01–R20 无重无缺
 *   2. 每行至少给出一个断言编号，且引用的编号都存在于 rubric.json
 *   3. 全部断言编号（V1–V6/F1–F10/Q1–Q4）至少被一行需求反查到（不留落单 rubric）
 *   4. 每行的实现落点里出现的 03_reference/ 文件路径真实存在
 *   5. 01_requirement/验收口径.md 含全部 20 个需求编号与全部 20 个断言编号
 *
 * 用法：tsx tools/check_requirement_map.ts        退出码 0 = PASS
 */
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(here, '../..')
const fails: string[] = []
const ok = (cond: boolean, msg: string) => { if (!cond) fails.push(msg) }

const R = JSON.parse(readFileSync(resolve(PKG, '04_rubric/rubric.json'), 'utf8'))
const rubricIds: string[] = (R.items ?? []).map((x: any) => x.id)

const mapTxt = readFileSync(resolve(PKG, 'docs/REQUIREMENT_MAP.md'), 'utf8')
const rows: { id: string; ids: string[]; where: string }[] = []
for (const line of mapTxt.split('\n')) {
  if (!/^\|\s*R\d{2}\s*\|/.test(line)) continue
  const cells = line.split('|').slice(1, -1).map((c) => c.trim())
  if (cells.length < 5) continue
  rows.push({ id: cells[0], where: cells[3], ids: cells[4].split('/').map((s) => s.trim()).filter(Boolean) })
}

// 1. 20 行
ok(rows.length === 20, `需求行应为 20 行，实为 ${rows.length}`)
const want = Array.from({ length: 20 }, (_, i) => 'R' + String(i + 1).padStart(2, '0'))
ok(new Set(rows.map((r) => r.id)).size === rows.length, '需求编号有重复')
ok(want.every((w) => rows.some((r) => r.id === w)), '缺需求编号：' + want.filter((w) => !rows.some((r) => r.id === w)).join(','))

// 2. 每行至少一个断言编号，且都在 rubric 里
for (const r of rows) {
  ok(r.ids.length >= 1, `${r.id} 没有断言编号落点`)
  for (const i of r.ids) ok(rubricIds.includes(i), `${r.id} 引用了不存在的断言编号 ${i}`)
}

// 3. 每个 rubric 都被反查
const used = new Set(rows.flatMap((r) => r.ids))
const orphan = rubricIds.filter((i) => !used.has(i))
ok(orphan.length === 0, '以下 rubric 没有被任何需求行反查到：' + orphan.join(','))

// 4. 落点文件存在
const missing: string[] = []
for (const r of rows) {
  const m = r.where.match(/03_reference\/[A-Za-z0-9_./\-]+\.[a-z]+/g) ?? []
  for (const rel of m) {
    if (!existsSync(resolve(PKG, rel))) missing.push(`${r.id} → ${rel}`)
  }
}
ok(missing.length === 0, '落点文件不存在：' + missing.join('; '))

// 5. 验收口径同步
const accTxt = readFileSync(resolve(PKG, '01_requirement/验收口径.md'), 'utf8')
for (const w of want) ok(accTxt.includes(`| ${w} |`), `验收口径.md 缺需求行 ${w}`)
for (const i of rubricIds) ok(accTxt.includes(i), `验收口径.md 缺断言编号 ${i}`)

console.log(`需求行：${rows.length}（${rows[0]?.id}…${rows[rows.length - 1]?.id}）`)
console.log(`断言编号覆盖：${used.size}/${rubricIds.length} 全部反查 ${orphan.length === 0 ? '通过' : '失败'}`)
console.log(`落点文件存在性：检查 ${rows.reduce((n, r) => n + (r.where.match(/03_reference\/[A-Za-z0-9_./\-]+\.[a-z]+/g) ?? []).length, 0)} 处，缺 ${missing.length} 处`)
if (fails.length) {
  console.log('\nFAIL：')
  for (const f of fails) console.log(' - ' + f)
  console.log('RESULT: FAIL')
  process.exit(1)
}
console.log('RESULT: PASS')
