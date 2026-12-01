#!/usr/bin/env node
/**
 * 发布验收清单的可执行版本（README 18.5 的权威执行入口）。
 *
 * 设计取舍：
 * - 只调用各模块自己的入口，不重新实现测试或契约逻辑；文档说怎么验，
 *   这里就按文档原样跑，避免「验收脚本自己另立一套标准」。
 * - 产物检查分两层：默认只验报告（可在任意机器重跑）；只有传入
 *   --artifacts 时才验证本机实测留下的真实 .exe / .app 产物。
 * - 不引入第三方依赖：Node 标准库的 spawnSync 足够。
 *
 * 用法：
 *   node contracts/acceptance.mjs
 *   node contracts/acceptance.mjs --artifacts
 *   node contracts/acceptance.mjs --root /path/to/Wacmin --skip-exeonmac-tests
 *   node contracts/acceptance.mjs --honesty  # C3.1: 运行诚实性硬化测试
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = join(HERE, '..')

function parseArgs(argv) {
  const opts = {
    root: DEFAULT_ROOT,
    artifacts: false,
    skipExeonmacTests: false,
    honesty: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--artifacts') opts.artifacts = true
    else if (arg === '--skip-exeonmac-tests') opts.skipExeonmacTests = true
    else if (arg === '--honesty') opts.honesty = true
    else if (arg === '--root' && argv[i + 1]) opts.root = argv[++i]
    else {
      process.stderr.write(`未知参数：${arg}\n`)
      process.exit(2)
    }
  }
  return opts
}

const opts = parseArgs(process.argv.slice(2))
const results = []

/** 跑一条命令；expect 可追加输出断言，防止「退出 0 但内容空转」。fail: true 时反转退出码判断（用于失败路径测试）。 */
function run(name, cmd, args, { cwd = opts.root, expect, timeoutMs = 900000, fail } = {}) {
  const started = Date.now()
  // node --test 的通配符由 shell 展开；其余命令不用 shell，避免参数被二次解释。
  const useShell = cmd === 'node' && args[0] === '--test'
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: timeoutMs, shell: useShell })
  const out = ((r.stdout || '') + (r.stderr || '')).trim()
  const ok = (fail ? r.status !== 0 : r.status === 0) && (!expect || expect(out))
  results.push({ name, ok, status: r.status, durationMs: Date.now() - started, tail: out.split('\n').slice(-5).join('\n') })
  /*
   * T-FIX-05：`rc=` 必须与手动跑出来的退出码同源。spawnSync 在子进程被信号
   * 杀掉或启动失败时把 status 记成 null —— 打印成 `rc=null` 看不出是哪种，
   * 所以把 signal 与 error 一并带出，宁可长一行。
   */
  const rcText = r.status === null
    ? `null(signal=${r.signal ?? 'none'}, error=${r.error?.code ?? 'none'})`
    : String(r.status)
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name} (rc=${rcText}, ${Date.now() - started}ms)\n`)
  if (!ok) process.stdout.write(out.slice(-4000) + '\n')
  return ok
}

/**
 * 裸跑一条命令，不记结果。诚实性组要先拿到输出再决定怎么断言，
 * 而 `run()` 是「跑 + 立即判定」的一体式，两者职责不同。
 *
 * @returns {{status: number|null, out: string, stdout: string}}
 */
function spawnRaw(cmd, args, { cwd = opts.root, env = {}, timeoutMs = 900000 } = {}) {
  const r = spawnSync(cmd, args, {
    cwd, encoding: 'utf8', timeout: timeoutMs, env: { ...process.env, ...env },
  })
  return {
    status: r.status,
    out: ((r.stdout || '') + (r.stderr || '')).trim(),
    stdout: r.stdout || '',
  }
}

/** 把一次已经跑完的命令记成一条结果（判定由调用方给出）。 */
function record(name, ok, detail, durationMs = 0) {
  results.push({
    name, ok, status: detail.status ?? null, durationMs,
    tail: (detail.out || '').slice(-800),
  })
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name} (rc=${String(detail.status)})\n`)
  if (!ok) process.stdout.write(`${(detail.out || '').slice(-2000)}\n`)
}

const NODE_TESTS = {
  mac2win: ['node', ['--test', 'test/*.test.mjs']],
  win2mac: ['node', ['--test', 'test/*.test.mjs']],
  apponwin: ['node', ['--test', 'test/*.test.mjs']],
  console: ['node', ['--test', 'test/*.test.mjs']],
  ai: ['node', ['--test', 'test/*.test.mjs']],
  contracts: ['node', ['--test', '*.test.mjs']],
}

// 仓库级门禁：契约、文档、四方向入口。
run('validate', 'node', ['contracts/validate.mjs'])
run('doc-counts', 'node', ['contracts/doc-counts.mjs', '--check'])
run('console-contract', 'node', ['console/bin/wacmin-console.mjs', 'contract'])
run('console-doctor', 'node', ['console/bin/wacmin-console.mjs', 'doctor'])
run('exeonmac-deps', 'python3', ['tests/check_deps.py'], { cwd: join(opts.root, 'exeonmac') })

// 各模块全量测试。这里用 shell 展开通配符，行为与开发者在终端里一致。
for (const [dir, [cmd, args]] of Object.entries(NODE_TESTS)) {
  run(`tests:${dir}`, cmd, args, { cwd: join(opts.root, dir), shell: true })
}
if (!opts.skipExeonmacTests) {
  run('tests:exeonmac', 'python3', ['-m', 'unittest', 'discover', '-s', 'tests'], {
    cwd: join(opts.root, 'exeonmac'),
    expect: out => out.includes('OK'),
  })
}

// 报告与产物：默认只查 verifiable 的报告；--artifacts 才要求本机实测文件在。
const evidenceDir = process.env.WACMIN_EVIDENCE_DIR || join(opts.root, '.acceptance')
const e2eExe = join(evidenceDir, 'e2e-1.0.0-x86-setup.exe')
const e2eReport = join(evidenceDir, 'report.json')
const wexeReport = join(evidenceDir, 'wepack-build.json')

if (opts.artifacts) {
  if (existsSync(e2eExe)) {
    run('mac2win-verify', 'node', ['mac2win/bin/mac2win.mjs', 'verify', e2eExe])
  } else {
    results.push({ name: 'mac2win-verify', ok: false, status: null, tail: `缺少 ${e2eExe}` })
    process.stdout.write(`FAIL mac2win-verify (缺少产物)\n`)
  }
} else if (existsSync(e2eExe)) {
  run('mac2win-verify', 'node', ['mac2win/bin/mac2win.mjs', 'verify', e2eExe])
}
if (existsSync(e2eReport)) {
  run('mac2win-report', 'node', ['contracts/validate.mjs', '--report', e2eReport])
}
if (existsSync(wexeReport)) {
  run('wepack-build-report', 'python3', ['-c',
    `import json,sys; d=json.load(open(sys.argv[1])); assert d['ok']; checks=d['package']['checks']; assert len(checks)==10 and all(c['ok'] for c in checks); assert d['install']['verify']['passed']`,
    wexeReport,
  ])
}
run('viewport-check', 'node', ['scripts/viewport-check.mjs'], { cwd: join(opts.root, 'console') })

// 四方向失败路径：每个方向的 CLI 在输入不存在时都应返回退出码 2。
// 这是 C2.1 / C2.6 的核心要求——同语义同码，四方向行为一致。
run('fail:mac2win-not-found', 'node', ['mac2win/bin/mac2win.mjs', 'build', '/__wacmin_acceptance_nonexistent__'], {
  expect: out => /M2W_1002/u.test(out), fail: true,
})
run('fail:win2mac-not-found', 'node', ['win2mac/bin/win2mac.mjs', 'build', '/__wacmin_acceptance_nonexistent__'], {
  expect: out => /W2M_1002/u.test(out), fail: true,
})
run('fail:apponwin-not-found', 'node', ['apponwin/bin/apponwin.mjs', 'assess', '/__wacmin_acceptance_nonexistent__'], {
  expect: out => /AOW_1002/u.test(out), fail: true,
})

// console 子命令：run / status / doctor 的完整链路。
run('console-run-mac2win', 'node', ['console/bin/wacmin-console.mjs', 'run', 'mac2win', 'doctor'])
run('console-run-win2mac', 'node', ['console/bin/wacmin-console.mjs', 'run', 'win2mac', 'doctor'])
run('console-run-exeonmac', 'node', ['console/bin/wacmin-console.mjs', 'run', 'exeonmac', 'version'])
run('console-list', 'node', ['console/bin/wacmin-console.mjs', 'list'])

// 失败路径：配置错误与未知命令。
run('fail:mac2win-invalid-target', 'node', ['mac2win/bin/mac2win.mjs', 'build', '--target', 'invalid-target', '.'], {
  expect: out => /M2W_1003|target.*不合法/u.test(out), fail: true,
})
run('fail:win2mac-unknown-option', 'node', ['win2mac/bin/win2mac.mjs', 'build', '--unknown-flag', '.'], {
  expect: out => /Unknown option/u.test(out), fail: true,
})
run('fail:console-unknown-subcmd', 'node', ['console/bin/wacmin-console.mjs', 'status'], {
  expect: out => /未知命令/u.test(out), fail: true,
})
run('fail:console-unknown-direction', 'node', ['console/bin/wacmin-console.mjs', 'run', 'nonexistent'], {
  expect: out => /用法/u.test(out), fail: true,
})

/*
 * C3.1 诚实性硬化：四方向的「缺工具」路径必须真的被测到。
 *
 * ## 这一组此前是假的
 *
 * 三条断言原本都是 `verify --help` / `--help` 配 `fail: true` —— 它们
 * 期待 `--help` 退出非 0，而三个 CLI 的 `--help` 一律退 0。也就是说这
 * 三条一直在 FAIL，而「FAIL」被当成了「守住了」。`--help` 也不会碰
 * 7-Zip、plutil、WSL2 中的任何一个：它测的是参数解析，不是缺工具。
 *
 * 现在的做法是**真的把工具拿掉**：
 *
 *   - mac2win：`MAC2WIN_NO_7ZIP=1` 让七元探测直接返回未找到（这是产品
 *     自己提供的开关，不是测试专用后门），再拿真实产物去 verify。
 *   - win2mac：把 PATH 清空，`execFile('plutil')` 真的 ENOENT。
 *   - apponwin：宿主非 Windows，WSL2 与 Darling 真的探测不到。
 *
 * 三条都必须退 5（缺外部依赖），而不是 0 或 7 —— 5 与 7 的区别就是
 * 「没验」与「验了不通过」的区别，把两者混成一个码，报告就失去意义。
 */
if (opts.honesty) {
  const tmpRoot = mkdtempSync(join(tmpdir(), 'wacmin-honesty-'))

  // ---- mac2win：缺 7-Zip ----
  const candidateExe = [
    process.env.WACMIN_HONESTY_EXE,
    join(evidenceDir, 'e2e-1.0.0-x86-setup.exe'),
    '/tmp/e2e/out/e2e-1.0.0-x86-setup.exe',
  ].filter((p) => typeof p === 'string' && existsSync(p))
  let exe = candidateExe[0] ?? null
  if (exe === null) {
    /*
     * 没有现成产物就现场造一个。诚实性组是可选组（`--honesty`），
     * 造一次产物的成本可以接受；而用假 PE 代替真产物会让这条断言
     * 退化成「校验器能读 PE 头」，测不到 7-Zip 缺失时的降级。
     */
    const proj = join(tmpRoot, 'proj')
    mkdirSync(join(proj, 'dist'), { recursive: true })
    writeFileSync(join(proj, 'package.json'), '{"name":"honesty","version":"1.0.0"}')
    writeFileSync(join(proj, 'dist', 'index.html'), '<h1>honesty</h1>')
    const built = spawnRaw('node', ['mac2win/bin/mac2win.mjs', 'build', proj,
      '--out', join(tmpRoot, 'out')])
    const outDir = join(tmpRoot, 'out')
    if (existsSync(outDir)) {
      const found = readdirSync(outDir).filter((n) => n.endsWith('.exe'))
      if (found.length > 0) exe = join(outDir, found[0])
    }
    if (exe === null) {
      record('honesty:mac2win-missing-7zip', false, built)
      exe = null
    }
  }

  if (exe !== null) {
    const v = spawnRaw('node', ['mac2win/bin/mac2win.mjs', 'verify', exe, '--report'],
      { env: { MAC2WIN_NO_7ZIP: '1' } })
    let parsed = null
    try { parsed = JSON.parse(v.stdout) } catch { parsed = null }
    /*
     * 除了退出码与文案，还要报告本身自洽：ok=false、exitCode=5、
     * 错误码 M2W_2001。缺工具时报告若写 ok=true / exitCode=0，
     * 脚本按报告读就会当成「验过了」—— 这正是 C3.1 要防的那种谎。
     */
    const reportOk = parsed !== null
      && parsed.ok === false
      && parsed.exitCode === 5
      && parsed.error !== null && parsed.error.code === 'M2W_2001'
    const ok = v.status === 5
      && /7-Zip|sevenzip/u.test(v.out)
      && /(没有验证|未验证)/u.test(v.out)
      && reportOk
    record('honesty:mac2win-missing-7zip', ok, v)
  }

  // ---- win2mac：缺 plutil ----
  {
    const payload = join(tmpRoot, 'w2m-payload')
    mkdirSync(payload, { recursive: true })
    copyFileSync(process.execPath, join(payload, 'Demo'))
    const built = spawnRaw('node', ['win2mac/bin/win2mac.mjs', 'build', payload,
      '--executable', join(payload, 'Demo'),
      '--out', join(tmpRoot, 'w2m'), '--name', 'HonestyDemo', '--version', '1.0.0'])
    const zip = join(tmpRoot, 'w2m', 'HonestyDemo (Mac).zip')
    const unzipped = spawnRaw('unzip', ['-q', zip, '-d', join(tmpRoot, 'w2m-x')])
    const appDir = join(tmpRoot, 'w2m-x', 'HonestyDemo (Mac).app')
    if (built.status === 0 && unzipped.status === 0 && existsSync(appDir)) {
      const v = spawnRaw(process.execPath, ['win2mac/bin/win2mac.mjs', 'verify', appDir],
        { env: { PATH: '' } })
      const ok = v.status === 5 && /未验证/u.test(v.out) && /plutil/u.test(v.out)
      record('honesty:win2mac-missing-plutil', ok, v)
    } else {
      record('honesty:win2mac-missing-plutil', false, built.status === 0 ? unzipped : built)
    }
  }

  // ---- apponwin：缺 WSL2 / Darling ----
  {
    const v = spawnRaw('node', ['apponwin/bin/apponwin.mjs', 'spike'])
    /*
     * 宿主本就是 macOS，spike 的三条门槛必然 blocked。这里要的是
     * 「未验证」被如实说出来并退 5：把 blocked 当 pass、或退出码 0，
     * 都会让 CI 在没验证的情况下继续推进。
     */
    const ok = v.status === 5 && /未验证/u.test(v.out)
      && !/三条门槛全部实际执行并通过/u.test(v.out)
    record('honesty:apponwin-missing-wsl2', ok, v)
  }

  // ---- console：四方向 doctor 聚合 ----
  run('honesty:console-doctor', 'node', ['console/bin/wacmin-console.mjs', 'doctor'])
}

const failed = results.filter(r => !r.ok)
process.stdout.write(`\n${results.length - failed.length}/${results.length} passed\n`)
if (failed.length) {
  process.stderr.write(`失败项：${failed.map(r => r.name).join(', ')}\n`)
  process.exit(1)
}
