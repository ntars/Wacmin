#!/usr/bin/env node
// 验收命令哈希台账（手册 0A.6）。
//
// 拦的是「测试红了就改断言」：改 contracts/ 下的守卫脚本或方向侧的 verify 测试，
// 必须在 ACCEPTANCE.log 里留一行理由，否则 --verify 退 1。
//
// 用法：
//   node tools/acceptance-ledger.mjs --seal --confirm          # 封存（写 ACCEPTANCE.sha256）
//   node tools/acceptance-ledger.mjs --verify                  # 校验
//   node tools/acceptance-ledger.mjs --list                    # 只列出会进台账的文件
//
// --seal 必须带 --confirm：封存等于宣布「这一版断言是基准」，误触的代价是
// 把某次改坏的断言固化成基线。手册 0A.6 明写这一步需人工确认。

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, appendFileSync } from 'node:fs'
import { join, relative, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')

// 进台账的范围：契约守卫脚本与它们的测试、契约 JSON、两侧 verify 测试、零跳过检查器。
// 收得紧一点：这些是「判据本身」。产品代码不在台账里——它本来就该被改。
const GLOBS = [
  'contracts/*.mjs',
  'contracts/*.json',
  'tools/check-no-skips.mjs',
  'mac2win/test/verify-honesty.test.mjs',
  'win2mac/test/verify.test.mjs',
]

const LEDGER = 'ACCEPTANCE.sha256'
const LOG = 'ACCEPTANCE.log'

function filesUnder(root) {
  const out = []
  for (const pattern of GLOBS) {
    const dir = pattern.slice(0, pattern.lastIndexOf('/'))
    const name = pattern.slice(pattern.lastIndexOf('/') + 1)
    const abs = join(root, dir)
    if (!existsSync(abs)) continue
    for (const entry of readdirSync(abs)) {
      if (!statSync(join(abs, entry)).isFile()) continue
      if (!matchGlob(name, entry)) continue
      out.push(join(dir, entry))
    }
  }
  return out.sort()
}

function matchGlob(pattern, name) {
  if (pattern === '*') return true
  if (pattern.startsWith('*.')) return name.endsWith(pattern.slice(1))
  return pattern === name
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function readLedger(root) {
  const path = join(root, LEDGER)
  if (!existsSync(path)) return null
  const map = new Map()
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const m = /^([0-9a-f]{64})\s{2}(.+)$/u.exec(t)
    if (m) map.set(m[2], m[1])
  }
  return map
}

/** 最后一次封存的时间戳；此前的日志行不算「已登记」。 */
function lastSealAt(root) {
  const path = join(root, LOG)
  if (!existsSync(path)) return null
  const lines = readFileSync(path, 'utf8').split('\n')
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const m = /^SEAL\s+(\S+)/u.exec(lines[i].trim())
    if (m) return m[1]
  }
  return null
}

/** 日志里「封存之后」提到该文件的行。 */
function registered(root, rel) {
  const path = join(root, LOG)
  if (!existsSync(path)) return false
  const since = lastSealAt(root)
  return readFileSync(path, 'utf8').split('\n').some((line) => {
    const t = line.trim()
    if (!t || t.startsWith('SEAL')) return false
    const iso = /^(\d{4}-\d{2}-\d{2}T\S+)/u.exec(t)
    if (!iso) return false
    if (since && iso[1] <= since) return false
    return t.includes(rel)
  })
}

function seal(root) {
  const files = filesUnder(root)
  if (files.length === 0) {
    process.stderr.write('没有匹配到任何文件，拒绝封存空台账\n')
    return 2
  }
  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/u, 'Z')
  const body = [
    '# Wacmin 验收命令台账 v1（手册 0A.6）',
    `# 封存时间: ${stamp}`,
    `# 文件数: ${files.length}`,
    '# 校验: node tools/acceptance-ledger.mjs --verify',
    ...files.map((rel) => `${sha256(join(root, rel))}  ${rel}`),
    '',
  ].join('\n')
  writeFileSync(join(root, LEDGER), body)
  appendFileSync(join(root, LOG), `SEAL ${stamp} ${files.length} files\n`)
  process.stdout.write(`已封存 ${files.length} 个文件 → ${LEDGER}（${stamp}）\n`)
  return 0
}

function verify(root) {
  const ledger = readLedger(root)
  if (!ledger) {
    process.stderr.write(`找不到 ${LEDGER}；先跑 --seal --confirm\n`)
    return 2
  }
  const files = filesUnder(root)
  const problems = []
  let modifiedRegistered = 0
  for (const rel of files) {
    const want = ledger.get(rel)
    const got = sha256(join(root, rel))
    if (!want) {
      problems.push(`${rel.padEnd(44)} NEW (未入账)`)
      continue
    }
    if (want === got) {
      process.stdout.write(`${rel.padEnd(44)} OK\n`)
      continue
    }
    if (registered(root, rel)) {
      modifiedRegistered += 1
      process.stdout.write(`${rel.padEnd(44)} MODIFIED (已登记)\n`)
    } else {
      problems.push(`${rel.padEnd(44)} MODIFIED (未登记)`)
    }
  }
  for (const rel of ledger.keys()) {
    if (!existsSync(join(root, rel))) problems.push(`${rel.padEnd(44)} MISSING`)
  }
  if (problems.length > 0) {
    for (const p of problems) process.stderr.write(`${p}\n`)
    process.stderr.write(`→ 退出 1：${problems.length} 处需要登记或封存\n`)
    return 1
  }
  process.stdout.write(`→ 退出 0：${files.length} 个文件与台账一致（其中 ${modifiedRegistered} 个已登记改动）\n`)
  return 0
}

function main(argv) {
  const root = (() => {
    const i = argv.indexOf('--root')
    return i >= 0 && argv[i + 1] ? resolve(argv[i + 1]) : REPO
  })()
  if (argv.includes('--list')) {
    for (const rel of filesUnder(root)) process.stdout.write(`${rel}\n`)
    return 0
  }
  if (argv.includes('--seal')) {
    if (!argv.includes('--confirm')) {
      process.stderr.write('--seal 需要 --confirm（手册 0A.6：封存需人工确认）\n')
      return 2
    }
    return seal(root)
  }
  if (argv.includes('--verify')) return verify(root)
  process.stderr.write('用法：--seal --confirm | --verify | --list [--root <dir>]\n')
  return 2
}

process.exitCode = main(process.argv.slice(2))
