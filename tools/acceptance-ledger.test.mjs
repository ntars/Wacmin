import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const TOOL = join(dirname(fileURLToPath(import.meta.url)), 'acceptance-ledger.mjs')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'ledger-'))
  mkdirSync(join(root, 'contracts'))
  mkdirSync(join(root, 'mac2win/test'), { recursive: true })
  mkdirSync(join(root, 'win2mac/test'), { recursive: true })
  writeFileSync(join(root, 'contracts/validate.mjs'), 'export const a = 1\n')
  writeFileSync(join(root, 'contracts/validate.test.mjs'), '// t\n')
  writeFileSync(join(root, 'contracts/exit-codes.json'), '{}\n')
  writeFileSync(join(root, 'mac2win/test/verify-honesty.test.mjs'), '// h\n')
  writeFileSync(join(root, 'win2mac/test/verify.test.mjs'), '// v\n')
  return root
}

const run = (root, ...args) => spawnSync(process.execPath, [TOOL, ...args, '--root', root], { encoding: 'utf8' })

test('--seal 不带 --confirm 退 2，且不写台账', () => {
  const root = fixture()
  const r = run(root, '--seal')
  assert.equal(r.status, 2)
  assert.match(r.stderr, /--confirm/u)
  assert.throws(() => readFileSync(join(root, 'ACCEPTANCE.sha256')))
  rmSync(root, { recursive: true, force: true })
})

test('封存后 --verify 全 OK 且退 0', () => {
  const root = fixture()
  assert.equal(run(root, '--seal', '--confirm').status, 0)
  const r = run(root, '--verify')
  assert.equal(r.status, 0)
  assert.match(r.stdout, /contracts\/validate\.mjs\s+OK/u)
  assert.match(r.stdout, /→ 退出 0/u)
  rmSync(root, { recursive: true, force: true })
})

test('改断言未登记 → 退 1 并点名 MODIFIED (未登记)', () => {
  const root = fixture()
  run(root, '--seal', '--confirm')
  writeFileSync(join(root, 'contracts/validate.test.mjs'), '// 改成恒真\n')
  const r = run(root, '--verify')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /contracts\/validate\.test\.mjs\s+MODIFIED \(未登记\)/u)
  rmSync(root, { recursive: true, force: true })
})

test('改断言并在日志登记理由 → 退 0 且标 MODIFIED (已登记)', () => {
  const root = fixture()
  run(root, '--seal', '--confirm')
  writeFileSync(join(root, 'contracts/validate.test.mjs'), '// 改断言\n')
  appendFileSync(join(root, 'ACCEPTANCE.log'), '2099-01-01T00:00:00Z contracts/validate.test.mjs 手册 0A.4 第 6 条：测试数真的变了\n')
  const r = run(root, '--verify')
  assert.equal(r.status, 0)
  assert.match(r.stdout, /MODIFIED \(已登记\)/u)
  rmSync(root, { recursive: true, force: true })
})

test('文件被删 → 退 1 并报 MISSING', () => {
  const root = fixture()
  run(root, '--seal', '--confirm')
  rmSync(join(root, 'contracts/exit-codes.json'))
  const r = run(root, '--verify')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /contracts\/exit-codes\.json\s+MISSING/u)
  rmSync(root, { recursive: true, force: true })
})

test('新增守卫未入账 → 退 1 并报 NEW', () => {
  const root = fixture()
  run(root, '--seal', '--confirm')
  writeFileSync(join(root, 'contracts/table-guard.mjs'), 'export {}\n')
  const r = run(root, '--verify')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /contracts\/table-guard\.mjs\s+NEW/u)
  rmSync(root, { recursive: true, force: true })
})

test('封存前的日志行不能当白名单', () => {
  const root = fixture()
  appendFileSync(join(root, 'ACCEPTANCE.log'), '2000-01-01T00:00:00Z contracts/validate.test.mjs 旧理由\n')
  run(root, '--seal', '--confirm')
  writeFileSync(join(root, 'contracts/validate.test.mjs'), '// 改\n')
  const r = run(root, '--verify')
  assert.equal(r.status, 1)
  rmSync(root, { recursive: true, force: true })
})

test('--list 只列台账范围内的文件', () => {
  const root = fixture()
  const r = run(root, '--list')
  assert.equal(r.status, 0)
  const lines = r.stdout.trim().split('\n')
  assert.deepEqual(lines, [
    'contracts/exit-codes.json',
    'contracts/validate.mjs',
    'contracts/validate.test.mjs',
    'mac2win/test/verify-honesty.test.mjs',
    'win2mac/test/verify.test.mjs',
  ])
  rmSync(root, { recursive: true, force: true })
})
