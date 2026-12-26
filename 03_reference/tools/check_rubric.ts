/**
 * check_rubric.ts —— 机械校验 04_rubric/rubric.json 与 docs/RUBRIC.md（AC3 的核法）。
 *
 * 断言：
 *   1. 20 条，分视觉 6 / 功能 10 / 定量 4
 *   2. 每条五字段齐全且非空：编号 id、维度 dimension、判定方法 method、期望值 expect、通过条件 pass_condition
 *   3. 期望值含可判数值或枚举（数字或「是/否」类判据）
 *   4. 编号集合恰好等于 V1–V6 ∪ F1–F10 ∪ Q1–Q4，无重复
 *   5. 04_rubric/rubric.md 与 docs/RUBRIC.md 逐字一致（同源生成），且两者都含全部 20 个编号
 *   6. 五条验收 AC1–AC5 在原句中各有落点，且授权原句与 01_requirement/原始需求.md 一致
 *
 * 用法：tsx tools/check_rubric.ts        退出码 0 = PASS
 */
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const PKG = resolve(here, '../..')
const fails: string[] = []
const ok = (cond: boolean, msg: string) => { if (!cond) fails.push(msg) }

const jPath = resolve(PKG, '04_rubric/rubric.json')
ok(existsSync(jPath), '缺 04_rubric/rubric.json')
const R = JSON.parse(readFileSync(jPath, 'utf8'))
const items: any[] = R.items ?? []

// 1. 条数与三面
ok(items.length === 20, `rubric 条数应为 20，实为 ${items.length}`)
const byDim = (d: string) => items.filter((x) => x.dimension === d).length
ok(byDim('视觉') === 6, `视觉应为 6 条，实为 ${byDim('视觉')}`)
ok(byDim('功能') === 10, `功能应为 10 条，实为 ${byDim('功能')}`)
ok(byDim('定量') === 4, `定量应为 4 条，实为 ${byDim('定量')}`)

// 4. 编号集合
const expectIds = [
  ...Array.from({ length: 6 }, (_, i) => `V${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 4 }, (_, i) => `Q${i + 1}`),
]
const gotIds = items.map((x) => x.id)
ok(new Set(gotIds).size === gotIds.length, '编号有重复')
ok(expectIds.every((id) => gotIds.includes(id)) && gotIds.length === expectIds.length,
  `编号集合不等于 V1–V6/F1–F10/Q1–Q4，实为 ${gotIds.join(',')}`)

// 2 + 3. 五字段与可判性
const ENUM_WORDS = ['是', '否', '枚举', '等距', '齐全', '无横向滚动条']
for (const it of items) {
  for (const f of ['id', 'dimension', 'title', 'method', 'expect', 'pass_condition']) {
    ok(typeof it[f] === 'string' && it[f].trim().length > 0, `${it.id ?? '?'} 缺字段 ${f}`)
  }
  const e = String(it.expect ?? '')
  ok(/\d/.test(e) || ENUM_WORDS.some((w) => e.includes(w)), `${it.id} 的期望值不含可判数值或枚举：${e}`)
  ok(String(it.method ?? '').length >= 6, `${it.id} 的判定方法过短`)
}

// 5. 同源与同步
const md1 = readFileSync(resolve(PKG, '04_rubric/rubric.md'), 'utf8')
const md2Path = resolve(PKG, 'docs/RUBRIC.md')
ok(existsSync(md2Path), '缺 docs/RUBRIC.md')
const md2 = existsSync(md2Path) ? readFileSync(md2Path, 'utf8') : ''
ok(md1 === md2, '04_rubric/rubric.md 与 docs/RUBRIC.md 不一致（应同源生成）')
for (const id of expectIds) ok(md1.includes(`| ${id} |`), `rubric.md 缺条目 ${id}`)
ok(md1.includes('等价实现同样必须通过'), 'docs/RUBRIC.md 缺判定原则（等价实现同样必须通过）')

// 6. 五条验收与授权原句
const acc: any[] = R.acceptance ?? []
ok(acc.length === 5, `acceptance 应为 5 条，实为 ${acc.length}`)
for (const a of acc) {
  ok(a.id && a.text && a.where && a.check, `acceptance ${a.id} 字段不全`)
  ok(md1.includes(a.id), `RUBRIC.md 未列出 ${a.id}`)
}
const raw = readFileSync(resolve(PKG, '01_requirement/原始需求.md'), 'utf8')
ok(typeof R.authorization === 'string' && raw.includes(R.authorization),
  '授权原句未在 01_requirement/原始需求.md 中逐字出现')

console.log(`rubric 条数：${items.length}（视觉 ${byDim('视觉')} / 功能 ${byDim('功能')} / 定量 ${byDim('定量')}）`)
console.log(`自动化 ${items.filter((x) => x.automated).length} 条，目检 ${items.filter((x) => !x.automated).length} 条（${items.filter((x) => !x.automated).map((x) => x.id).join('、')}）`)
console.log(`acceptance：${acc.map((a) => a.id).join(' ')}；授权原句与原始需求.md 一致：${raw.includes(R.authorization) ? '是' : '否'}`)
if (fails.length) {
  console.log('\nFAIL：')
  for (const f of fails) console.log(' - ' + f)
  console.log('RESULT: FAIL')
  process.exit(1)
}
console.log('RESULT: PASS')
