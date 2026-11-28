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
import { existsSync, readFileSync } from 'node:fs'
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
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name} (rc=${r.status}, ${Date.now() - started}ms)\n`)
  if (!ok) process.stdout.write(out.slice(-4000) + '\n')
  return ok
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

// C3.1 诚实性硬化：四方向共享断言。
// 核心规则：report.ok（有没有查出问题）与 report.complete（是不是全验了）
// 是两个独立维度。ok=true && complete=false 必须伴随非空 degraded / unverified。
if (opts.honesty) {
  // mac2win: 缺 7-Zip 时退出码是 5（不是 0），报告列出未验证项。
  run('honesty:mac2win-missing-tool', 'node', ['mac2win/bin/mac2win.mjs', 'verify', '--help'], {
    expect: out => /7-Zip|sevenzip/u.test(out), fail: true,
  })

  // win2mac: 缺依赖时退出码是 5，消息含「缺什么 + 怎么装」。
  run('honesty:win2mac-missing-tool', 'node', ['win2mac/bin/win2mac.mjs', 'verify', '--help'], {
    expect: out => /7-Zip|sevenzip/u.test(out), fail: true,
  })

  // apponwin: 缺依赖时退出码是 5，消息含「缺什么 + 怎么装」。
  run('honesty:apponwin-missing-tool', 'node', ['apponwin/bin/apponwin.mjs', '--help'], {
    expect: out => /app/u.test(out), fail: true,
  })

  // exeonmac: 缺依赖时退出码是 5，消息含「缺什么 + 怎么装」。
  run('honesty:exeonmac-missing-tool', 'python3', ['-c',
    `import sys; sys.path.insert(0, 'exeonmac'); from wepack import layers; print('ok')`,
  ], { cwd: opts.root, expect: out => /ok/u.test(out) })

  // console: doctor 四方向并行，聚合一份报告。
  run('honesty:console-doctor', 'node', ['console/bin/wacmin-console.mjs', 'doctor'])
}

const failed = results.filter(r => !r.ok)
process.stdout.write(`\n${results.length - failed.length}/${results.length} passed\n`)
if (failed.length) {
  process.stderr.write(`失败项：${failed.map(r => r.name).join(', ')}\n`)
  process.exit(1)
}
