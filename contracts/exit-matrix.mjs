#!/usr/bin/env node
// 退出码矩阵：把 contracts/exit-codes.json 的 9 个码逐个对到一条真命令上。
//
// 手册 0.2 判据 1 要求「构造 9 种失败，逐个核对 exit-codes.json」。此前这些码
// 散在 acceptance 的 fail:* 组、honesty 组与 doc-counts 里，没有一个地方能一眼
// 看到「9 个码都真的被抛过」。这个脚本就是那张表。
//
// 两类行，输出里分别标 live / contract：
//   live     —— 真跑一条命令，比较实际退出码与契约，再核对错误码前缀
//   contract —— 当前没有可复现的触发路径（3 属后续阶段、6 需一次真编译失败），
//               只核对「错误码 ↔ 段位 ↔ 退出码」三方映射，并写明缺什么
//
// 用法：
//   node contracts/exit-matrix.mjs                   # 6 live + 2 contract + 130 跳过
//   node contracts/exit-matrix.mjs --with-interrupt   # 追加 130（发 SIGINT，约 1s）
//   node contracts/exit-matrix.mjs --json

import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..')
const CONTRACT = JSON.parse(readFileSync(join(HERE, 'exit-codes.json'), 'utf8'))
const NODE = (args, opts = {}) => spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', timeout: 120_000, ...opts })

const scratch = mkdtempSync(join(tmpdir(), 'exit-matrix-'))
const project = join(scratch, 'proj')
mkdirSync(join(project, 'dist'), { recursive: true })
writeFileSync(join(project, 'package.json'), '{"name":"m","version":"1.0.0"}\n')
writeFileSync(join(project, 'dist/index.html'), '<html></html>\n')
const fakeExe = join(scratch, 'fake.exe')
writeFileSync(fakeExe, 'MZ fake')
const blob = join(scratch, 'blob.bin')
writeFileSync(blob, 'not an installer')
mkdirSync(join(scratch, 'out'), { recursive: true })

/** 契约自洽：每个码都有 meaning/when，段位落在 error-prefixes.segments 内。 */
function contractSanity() {
  const prefixes = JSON.parse(readFileSync(join(HERE, 'error-prefixes.json'), 'utf8'))
  const problems = []
  for (const [code, entry] of Object.entries(CONTRACT.codes)) {
    if (!entry.meaning || !entry.when) problems.push(`${code} 缺 meaning 或 when`)
    if (entry.errorSegment === null) continue
    for (const part of String(entry.errorSegment).split('/')) {
      const [from, to] = part.includes('-') ? part.split('-').map(Number) : [Number(part), Number(part)]
      if (!Number.isFinite(from) || !Number.isFinite(to)) { problems.push(`${code} 的段位 ${part} 不是数字`); continue }
      if (from > to) problems.push(`${code} 的段位区间 ${part} 反了`)
      if (!prefixes.segments[String(Math.floor(from / 1000) * 1000)])
        problems.push(`${code} 的段位 ${Math.floor(from / 1000) * 1000} 不在 error-prefixes.segments`)
    }
  }
  return problems
}

/** 3 的映射来自 exeonmac：PhaseNotImplemented → EOM_7001。 */
function checkNotImplementedMapping() {
  const r = spawnSync(
    'python3',
    ['-c', "from wepack.report import error_code_for; from wepack.errors import PhaseNotImplemented, ExitCode; print(error_code_for(PhaseNotImplemented('x', 3)), int(ExitCode.NOT_IMPLEMENTED))"],
    { cwd: join(REPO, 'exeonmac'), encoding: 'utf8', timeout: 60_000 },
  )
  const out = `${r.stdout ?? ''}`.trim()
  const ok = r.status === 0 && out === 'EOM_7001 3'
  return { ok, detail: `contract wepack → ${out || `${r.stderr ?? ''}`.trim().split('\n')[0] || 'no output'}` }
}

/** 6 的映射来自 mac2win：4001/5002 必须都落在退出码 6。 */
async function checkBuildFailureMapping() {
  const mod = await import(pathToFileURL(join(REPO, 'mac2win/src/core/errors.mjs')).href)
  const errors = mod.ErrorCode ?? {}
  const wanted = ['PROJECT_BUILD_FAILED', 'PROJECT_ARTIFACT_MISSING', 'NSIS_COMPILE_FAILED']
  const got = wanted.map((k) => errors[k]).filter(Boolean)
  const ok = got.length === wanted.length && got.every((c) => /^M2W_(4001|4002|5002)$/u.test(c))
  const declared = String(CONTRACT.codes['6']?.errorSegment ?? '')
  return { ok: ok && /4001/u.test(declared) && /5002/u.test(declared), detail: `contract mac2win → ${got.join(' / ')}；契约声明 ${declared}` }
}

function runLive(s) {
  const r = s.run()
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  const codeOk = r.status === Number(s.code)
  const errOk = s.expectError ? s.expectError.test(out) : true
  const detail = `live rc=${r.status}${codeOk ? '' : `（期望 ${s.code}）`}${errOk ? '' : '；错误码不匹配'}`
  return { ok: codeOk && errOk, detail }
}

function runInterrupt() {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['mac2win/bin/mac2win.mjs', 'build', project, '--out', join(scratch, 'out')], {
      cwd: REPO,
      stdio: 'ignore',
    })
    let sent = false
    const timer = setTimeout(() => { sent = true; child.kill('SIGINT') }, 900)
    child.on('exit', (code, signal) => { clearTimeout(timer); resolve({ code, signal, sent }) })
  })
}

const SCENARIOS = [
  { code: '0', name: '成功路径（--version）', kind: 'live', run: () => NODE(['mac2win/bin/mac2win.mjs', '--version']) },
  { code: '1', name: '未归类失败：EPERM 兜底 M2W_9999', kind: 'live',
    run: () => NODE(['mac2win/bin/mac2win.mjs', 'build', project, '--out', '/System/wacmin-nope']), expectError: /M2W_9999/u },
  { code: '2', name: '输入路径不存在 M2W_1002', kind: 'live',
    run: () => NODE(['mac2win/bin/mac2win.mjs', 'build', join(scratch, 'absent')]), expectError: /M2W_1002/u },
  { code: '3', name: '能力未实现（后续阶段 7001）', kind: 'contract', check: checkNotImplementedMapping,
    why: '当前四方向都已有实现，7001 只在后续阶段抛出；核对 wepack 的 PhaseNotImplemented 映射' },
  { code: '4', name: '安装器类型不支持 EOM_1005', kind: 'live',
    run: () => spawnSync('python3', ['-m', 'wepack.cli', 'detect', blob], { cwd: join(REPO, 'exeonmac'), encoding: 'utf8', timeout: 120_000 }),
    expectError: /EOM_1005|不支持/u },
  { code: '5', name: '缺外部依赖（AppOnWin 三门槛未验证）', kind: 'live',
    run: () => NODE(['apponwin/bin/apponwin.mjs', 'spike']), expectError: /未验证/u },
  { code: '6', name: '构建或安装失败（4001/4002/5002）', kind: 'contract', check: checkBuildFailureMapping,
    why: '真实 4001 需要一次真编译失败（makensis 可用且输入坏），本机不具备；核对错误码常量' },
  { code: '7', name: '产物校验失败：体积小于桩下限', kind: 'live',
    run: () => NODE(['mac2win/bin/mac2win.mjs', 'verify', fakeExe]), expectError: /校验未通过/u },
  { code: '130', name: '用户中断 SIGINT', kind: 'live', interrupt: true,
    why: '默认跳过：需在构建中途发信号，约 1s；--with-interrupt 打开' },
]

async function main(argv) {
  const json = argv.includes('--json')
  const withInterrupt = argv.includes('--with-interrupt')
  const sanity = contractSanity()
  const rows = []

  for (const s of SCENARIOS) {
    if (s.interrupt) {
      if (!withInterrupt) { rows.push({ ...s, ok: true, skipped: true, detail: 'SKIP（--with-interrupt 才跑）' }); continue }
      const r = await runInterrupt()
      const ok = r.sent && r.code === 130
      rows.push({ ...s, ok, detail: `live rc=${r.code}${r.signal ? ` signal=${r.signal}` : ''}` })
      continue
    }
    if (s.kind === 'contract') {
      const r = await s.check()
      rows.push({ ...s, ok: r.ok, detail: r.detail })
      continue
    }
    rows.push({ ...s, ...runLive(s) })
  }

  const bad = rows.filter((r) => !r.ok)
  const ok = bad.length === 0 && sanity.length === 0

  if (json) {
    process.stdout.write(`${JSON.stringify({ ok, rows: rows.map(({ code, name, kind, ok, detail, skipped }) => ({ code, name, kind, ok, detail, skipped: Boolean(skipped) })), sanity }, null, 2)}\n`)
  } else {
    const width = Math.max(...rows.map((r) => r.name.length))
    for (const r of rows) {
      process.stdout.write(`${r.ok ? '✓' : '✗'} ${r.code.padStart(3)}  ${r.name.padEnd(width)}  ${r.kind.padEnd(8)}  ${r.detail}\n`)
    }
    for (const p of sanity) process.stderr.write(`契约不自洽：${p}\n`)
    const live = rows.filter((r) => r.kind === 'live' && !r.skipped).length
    const contract = rows.filter((r) => r.kind === 'contract').length
    const skipped = rows.filter((r) => r.skipped).length
    process.stdout.write(`\n${rows.length} 个码：${live} live / ${contract} contract / ${skipped} skip；${ok ? '全部与契约一致' : `${bad.length} 处不一致`}\n`)
  }

  rmSync(scratch, { recursive: true, force: true })
  return ok ? 0 : 1
}

process.exitCode = await main(process.argv.slice(2))
