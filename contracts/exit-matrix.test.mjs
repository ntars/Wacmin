import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')
const CLI = join(HERE, 'exit-matrix.mjs')
const CONTRACT = JSON.parse(readFileSync(join(HERE, 'exit-codes.json'), 'utf8'))
const PREFIXES = JSON.parse(readFileSync(join(HERE, 'error-prefixes.json'), 'utf8'))

const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: REPO, encoding: 'utf8', timeout: 180_000 })

test('--json 覆盖契约里的每一个码，且汇总 ok', () => {
  const r = run('--json')
  assert.equal(r.status, 0, r.stderr)
  const report = JSON.parse(r.stdout)
  assert.equal(report.ok, true)
  assert.deepEqual(report.rows.map((x) => x.code), Object.keys(CONTRACT.codes))
  assert.deepEqual(report.sanity, [])
})

test('默认不跑 130，--with-interrupt 才跑', () => {
  const plain = JSON.parse(run('--json').stdout)
  const row130 = plain.rows.find((x) => x.code === '130')
  assert.equal(row130.skipped, true)
  assert.match(row130.detail, /--with-interrupt/u)
})

test('每条 live 行都报出了实际退出码，contract 行写明为什么没有 live', () => {
  const report = JSON.parse(run('--json').stdout)
  for (const row of report.rows) {
    if (row.kind === 'live' && !row.skipped) assert.match(row.detail, /^live rc=\d+/u, `${row.code} 没有实际退出码`)
    if (row.kind === 'contract') assert.match(row.detail, /^contract/u, `${row.code} 缺 contract 说明`)
  }
})

test('契约自身：9 个码都有 meaning/when，段位都落在 error-prefixes', () => {
  const codes = Object.entries(CONTRACT.codes)
  assert.equal(codes.length, 9)
  for (const [code, entry] of codes) {
    assert.ok(entry.meaning, `${code} 缺 meaning`)
    assert.ok(entry.when, `${code} 缺 when`)
    if (entry.errorSegment === null) continue
    for (const part of String(entry.errorSegment).split('/')) {
      const from = Number(part.split('-')[0])
      assert.ok(PREFIXES.segments[String(Math.floor(from / 1000) * 1000)], `${code} 的段位 ${from} 未定义`)
    }
  }
})