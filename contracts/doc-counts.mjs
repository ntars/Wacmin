#!/usr/bin/env node
/**
 * 校验 README 12.1 表格里的测试计数，并把它作为 CI 基线的唯一来源。
 *
 * ## 这个脚本为什么存在
 *
 * README 12.1 声明自己是「本仓库测试计数的唯一来源」，但这句话此前**没有
 * 任何东西在强制执行**。同一份数字实际存了四处：
 *
 *   1. README.md 12.1 表格
 *   2. README_EN.md 12.1 表格
 *   3. .github/workflows/ci.yml 的 `--min 132` / `--min 416` / `--min 43`
 *   4. 各模块测试实际跑出来的数量
 *
 * 前三处任何一处改动而其余不动，就会分叉。这不是假设 —— 本仓库已经发生过
 * 三次：总数写 978（实际 1150）、英文版把 mac2win 记成 131、6.5 与 THIRD-PARTY.md
 * 第八章各有一份互不相同的「未使用技术」清单。防漂移的办法不是「记住要同步
 * 修改」，而是让**同一个数字只有一个写入点，其余全部读它**。
 *
 * 所以这个脚本做两件事：
 *   - `--check`：表格自洽（合计 = 各分项之和）且两版语言逐项一致
 *   - `--min <模块>`：从表格读基线，供 CI 的 check-no-skips 使用，
 *     从而删掉 ci.yml 里那三个硬编码数字
 *
 * 它**不**知道测试实际跑出来多少 —— 那需要先跑测试。实时比对由
 * `--actual` 完成：传入某模块的测试日志，脚本解析出真实数量再与表格比，
 * 不等就退 1。这条命令是 2026-12-01 补上的：在此之前，脚本只校验
 * **表格自己跟自己对得上**，12.1 写「mac2win 185 项」而实跑 191 项，
 * `--check` 照样输出「✓ 计数一致」—— 自洽不等于正确，这是两回事。
 *
 * ## 为什么不做成 validate.mjs 的一部分
 *
 * validate.mjs 的职责是「四方向的退出码与报告契约」，那是运行期行为；
 * 本脚本检查的是文档声明，属于仓库元数据。两类东西的失败意味着完全不同
 * 的修复动作（前者改实现，后者改文档），混在一起会让报错信息难以归因。
 *
 * 用法：
 *   node contracts/doc-counts.mjs --check
 *   node contracts/doc-counts.mjs --min mac2win          # 输出 191
 *   node contracts/doc-counts.mjs --min mac2win --actual /tmp/m2w-tests.log
 *                                       # 实跑数与表格不符则退出码 1
 */

import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { checkAppendix } from './appendix-guard.mjs'
import { checkRepo as checkTables } from './table-guard.mjs'
import { checkRepo as checkSections } from './section-guard.mjs'

/** 附录 C 里被守着的数字个数，用于通过信息里报数（与 FACT_KEYS 同长）。 */
const FACT_COUNT = 8

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(HERE, '..')

/** 12.1 表格里出现过的模块名。顺序即表格顺序，报错时按它排。 */
const MODULES = ['mac2win', 'exeonmac', 'win2mac', 'apponwin', 'console', 'ai', 'contracts']

/**
 * 从 README 文本里抓出 12.1 表格的每一行。
 *
 * 中文版写 `132 项`，英文版写 `132`。两者都接受，因为这里要的是数字。
 * 合计行中文是 `**合计**`，英文是 `**Total**`，同样两种都认。
 *
 * ## 为什么必须限定在 12.1 那一节里
 *
 * 初版是扫描**整份** README 的所有表格行，同名的行后写覆盖先写。平时没事，
 * 因为 12.1 只此一张；但 15.13 记交付体检时加了一张历史对照表，里面也有
 * `| contracts | 79 | 58（且 1 项**红**）|` 这种行 —— 它排在 12.1 之后，
 * 于是 `--check` 读到的 contracts 是 **79**，而 12.1 明明写着 111。
 *
 * 实测复现：把 12.1 的 contracts 改成 111、合计算对，`--check` 仍报
 * 「合计写 1319，但分项之和是 1287」——**它读的是 300 行之外那张历史表**。
 * 这个缺陷本身不会误报（合计与分项都用同一份错读，加总仍然自洽），
 * 只有在改了真值时才会暴露，所以它能潜伏很久。
 *
 * 修法是先裁到 12.1 一节再解析。`--min` 也跟着受益：CI 的基线不该被
 * 正文里任何一张旁证表影响。
 *
 * @param {string} text 整份 README
 * @returns {{ rows: Map<string, number>, total: number|null }}
 */
export function parseCountTable(text) {
  const rows = new Map()
  let total = null

  for (const line of countTableSection(text).split('\n')) {
    if (!line.startsWith('|')) continue

    // 拆列并去掉首尾空串：`| a | b |` → ['a','b']
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
    if (cells.length < 2) continue

    // 第一列可能是 `**合计**` / `**Total**` / 普通模块名
    const rawName = cells[0].replace(/\*\*/g, '').trim()
    // 第二列可能是 `132 项` / `132` / `**1150 项**`
    const number = Number(cells[1].replace(/\*\*/g, '').replace(/项$/, '').trim())

    if (!Number.isFinite(number)) continue

    if (rawName === '合计' || rawName === 'Total') {
      total = number
    } else if (MODULES.includes(rawName)) {
      rows.set(rawName, number)
    }
  }

  return { rows, total }
}

/**
 * 裁出 12.1 那一节的正文。
 *
 * 找不到这一节时返回**全文**而不是空串：返回空串会让所有模块「缺行」，
 * 报错指向「表格缺 7 个模块」，掩盖真因「章节标题改了名」。返回全文时
 * 行为退回旧版（能跑，只是可能读到旁证表），比直接崩更好排查。
 *
 * @param {string} text
 * @returns {string}
 */
function countTableSection(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => /^### 12\.1 /u.test(line))
  if (start === -1) return text
  const body = []
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^#{2,3} /u.test(lines[i])) break
    body.push(lines[i])
  }
  return body.join('\n')
}

/** 读 README 全文。路径由调用方给，测试用它指向临时文件。 */
function readDoc(path) {
  if (!existsSync(path)) {
    throw new Error(`找不到文档：${path}`)
  }
  return readFileSync(path, 'utf8')
}

/** 收集所有问题而不是遇错即抛，一次把全部分歧列给用户。 */
function check(root) {
  const problems = []

  const zh = parseCountTable(readDoc(join(root, 'README.md')))
  const en = parseCountTable(readDoc(join(root, 'README_EN.md')))

  // 1) 中文版表格本身是否齐全
  for (const name of MODULES) {
    if (!zh.rows.has(name)) problems.push(`README.md 12.1 表格缺 ${name} 一行`)
  }

  // 2) 合计是否等于分项之和 —— 这是最容易错也最难靠眼睛发现的一条
  if (zh.total === null) {
    problems.push('README.md 12.1 表格缺合计行')
  } else {
    const sum = [...zh.rows.values()].reduce((acc, value) => acc + value, 0)
    if (sum !== zh.total) {
      const detail = [...zh.rows.entries()].map(([key, value]) => `${key} ${value}`).join(' + ')
      problems.push(`README.md 合计写 ${zh.total}，但分项之和是 ${sum}（${detail} = ${sum}）`)
    }
  }

  // 3) 两版语言逐项一致 —— 分叉过两次的地方
  for (const name of MODULES) {
    const inZh = zh.rows.get(name)
    const inEn = en.rows.get(name)
    if (inZh === undefined || inEn === undefined) continue
    if (inZh !== inEn) {
      problems.push(`12.1 两版不一致：${name} 中文版 ${inZh}，英文版 ${inEn}`)
    }
  }

  if (zh.total !== null && en.total !== null && zh.total !== en.total) {
    problems.push(`12.1 合计两版不一致：中文版 ${zh.total}，英文版 ${en.total}`)
  }

  return problems
}

/**
 * 读 12.1 表格里某个模块的计数，供 CI 当基线。
 *
 * 取不到就抛错而不是回退到 0 —— 回退到 0 意味着 `--min 0` 永远通过，
 * 等于把守卫关掉而报告全绿，正是本仓库反复踩过的坑。
 */
function minOf(root, moduleName) {
  const { rows } = parseCountTable(readDoc(join(root, 'README.md')))
  const value = rows.get(moduleName)
  if (value === undefined) {
    throw new Error(`12.1 表格里没有 ${moduleName}，无法取出 CI 基线`)
  }
  return value
}

/**
 * 从一份测试日志里读出「实际跑了多少项」。
 *
 * 三种汇总行都要认，因为本仓库的测试横跨两个运行器、两个 Node 版本：
 *
 *   - Node 22（CI）TAP 风格：`# tests 191`
 *   - Node 24+ 默认 reporter：`ℹ tests 191`
 *   - Python unittest：`Ran 552 tests in 302.1s`
 *
 * 读不出来时返回 `null`，**绝不返回 0**。0 会让「日志里没有汇总行」
 * 与「这个模块一项都没跑」长得一样，而后者本该是一次响亮的失败。
 *
 * @param {string} text 测试日志全文。
 * @returns {number | null}
 */
export function parseActualCount(text) {
  const node = /^[#ℹ]\s*tests\s+(\d+)\s*$/mu.exec(text)
  if (node !== null) return Number(node[1])
  const python = /^Ran (\d+) tests? in /mu.exec(text)
  if (python !== null) return Number(python[1])
  return null
}

function usage(message) {
  process.stderr.write(
    `${message}\n\n` +
      `用法：\n` +
      `  node contracts/doc-counts.mjs --check            # 12.1 计数 + 附录 C，CI 与 18.2 用这个\n` +
      `  node contracts/doc-counts.mjs --check-counts     # 只查 12.1（给夹具测试用）\n` +
      `  node contracts/doc-counts.mjs --check-appendix    # 只查附录 C\n` +
      `  node contracts/doc-counts.mjs --check-tables      # 只查表格结构\n` +
      `  node contracts/doc-counts.mjs --check-sections     # 只查两版小节编号对称\n` +
      `  node contracts/doc-counts.mjs --min <${MODULES.join('|')}>\n` +
      `  node contracts/doc-counts.mjs --min <模块> --actual <测试日志>\n` +
      `                                       # 实跑数与 12.1 不符则退出码 1\n` +
      `  node contracts/doc-counts.mjs --list\n`,
  )
  process.exit(2)
}

/** 跑 12.1 表格检查，返回问题清单。 */
function checkCounts(root) {
  return check(root)
}

/**
 * 打印问题并退出，或打印两行通过信息。
 *
 * @param {string[]} problems
 * @param {{counts: boolean, appendix: boolean, root: string}} options
 */
function report(problems, options) {
  if (problems.length > 0) {
    process.stderr.write(`✗ 文档计数不一致（${problems.length} 处）\n`)
    for (const problem of problems) {
      process.stderr.write(`  · ${problem}\n`)
    }
    process.exit(1)
  }
  if (options.counts) {
    const { rows } = parseCountTable(readDoc(join(options.root, 'README.md')))
    const sum = [...rows.values()].reduce((acc, value) => acc + value, 0)
    process.stdout.write(
      `✓ 12.1 计数一致：${MODULES.length} 个模块合计 ${sum} 项，两版逐项相同\n`,
    )
  }
  if (options.appendix) {
    process.stdout.write(
      `✓ 附录 C 自检清单：${FACT_COUNT} 个数字与代码常量、文档结构逐项相符，两版相同\n`,
    )
  }
  if (options.tables) {
    process.stdout.write('✓ 两版 README 表格结构：逐块与表头列数一致\n')
  }
  if (options.sections) {
    process.stdout.write('✓ 两版 README 小节编号：逐项存在，无单侧缺节\n')
  }
}

async function main(argv) {
  const rootIndex = argv.indexOf('--root')
  const root = rootIndex >= 0 ? argv[rootIndex + 1] : REPO_ROOT

  if (argv.includes('--list')) {
    const { rows, total } = parseCountTable(readDoc(join(root, 'README.md')))
    for (const name of MODULES) {
      process.stdout.write(`${name} ${rows.get(name) ?? '?'}\n`)
    }
    process.stdout.write(`total ${total ?? '?'}\n`)
    return
  }

  /*
   * `--min <模块> --actual <日志>`：拿实跑数与 12.1 交叉核对。
   *
   * 这是本脚本 2026-12-01 之前缺的那一环。只校验「表格自洽」时，
   * 12.1 写 mac2win 185 项而实跑 191 项，`--check` 依然退 0 并输出
   * 「✓ 计数一致」—— 它比的是表格自己跟自己对不对，从不问这个数字
   * 是否等于测试真的跑了多少。数字的真源是测试，不是文档。
   *
   * 与 `--min` 共用同一份表格读取（minOf），所以 CI 一条命令同时得到
   * 基线与交叉核对：相符就照旧把数字打到 stdout 供 check-no-skips 使用，
   * 不符就退 1 —— 不匹配的输出必须进 stderr，否则 `MIN=$(...)` 会把
   * 错误信息当成基线值喂给下一步。
   */
  const actualIndex = argv.indexOf('--actual')
  if (actualIndex >= 0) {
    const logPath = argv[actualIndex + 1]
    if (logPath === undefined || logPath.startsWith('-')) {
      usage('--actual 后面需要测试日志路径')
    }
    const minIdx = argv.indexOf('--min')
    const moduleName = minIdx >= 0 ? argv[minIdx + 1] : undefined
    if (moduleName === undefined || moduleName.startsWith('-')) {
      usage('--actual 需要与 --min <模块名> 一起用')
    }
    const declared = minOf(root, moduleName)
    let text
    try {
      text = readFileSync(logPath, 'utf8')
    } catch (error) {
      process.stderr.write(`✗ 读不到测试日志 ${logPath}：${error.message}\n`)
      process.exit(1)
    }
    const actual = parseActualCount(text)
    if (actual === null) {
      process.stderr.write(
        `✗ ${logPath} 里没有「# tests N」或「Ran N tests」汇总行 —— ` +
        '读不出实际测试数，也就不能拿它当通过\n')
      process.exit(1)
    }
    if (actual !== declared) {
      process.stderr.write(
        `✗ ${moduleName}：12.1 写 ${declared} 项，实际跑了 ${actual} 项` +
        `（差 ${actual - declared}）\n` +
        '  改 README 12.1，不要改这条断言 —— 数字的真源是实测输出。\n')
      process.exit(1)
    }
    process.stdout.write(`${declared}\n`)
    return
  }

  const minIndex = argv.indexOf('--min')
  if (minIndex >= 0) {
    const moduleName = argv[minIndex + 1]
    if (moduleName === undefined || moduleName.startsWith('-')) {
      usage('--min 后面需要模块名')
    }
    const value = minOf(root, moduleName)
    process.stdout.write(`${value}\n`)
    return
  }

  /*
   * `--check` 一把跑完两件事：12.1 的测试计数，与附录 C 的 8 个文档事实。
   *
   * 附录 C 那 8 个数字全是人手数出来的，2026-11-19 的 W-03 巡检里 9 处
   * 文档缺陷有 4 处正是这一类。实测过：把「37 个配置项」改成 32、
   * 「二十五条亮点」改成二十，加上这层守卫之前的 `--check` 照样输出
   * 「✓ 计数一致」—— 等于没守。
   *
   * 放进同一个命令而不是另开一个，是因为 CI 与 18.2 检查块已经在跑
   * `--check`；加一个需要人记得去跑的新命令，等于给它一个被遗忘的机会。
   *
   * 另两个只跑一半的入口是给测试用的：12.1 的夹具只造两份 README，
   * 附录 C 的夹具还要 `THIRD-PARTY.md` 与 `config.mjs`，混在一起会让两边都
   * 被迫造一堆与本用例无关的文件，测试意图反而看不清。
   */
  const wantCounts = argv.includes('--check') || argv.includes('--check-counts')
  const wantAppendix = argv.includes('--check') || argv.includes('--check-appendix')
  const wantTables = argv.includes('--check') || argv.includes('--check-tables')
  const wantSections = argv.includes('--check') || argv.includes('--check-sections')

  if (wantCounts || wantAppendix || wantTables || wantSections) {
    const problems = []
    if (wantCounts) problems.push(...checkCounts(root))
    if (wantAppendix) problems.push(...await checkAppendix(root))
    /*
     * 表格结构放进 `--check` 而不是另开命令。
     *
     * 2026-11-22 抓到 15.7 表有 3 行少一整列，而这三行在 HEAD 上就存在、
     * 前三轮 JOURNAL 却都写着「表格异常 0」—— 那些结论来自一个只数「是不是
     * 表格行」的检查，从不与表头比列数。同一个命令里多跑这一项，才能让它
     * 跟着 CI 一起跑；需要人记得单独跑的新命令，等于给它被遗忘的机会。
     *
     * 小节编号对称同理，但病因更深一层：本轮往中文版加了整节 15.32、英文版
     * 没加，`--check` 照旧报「两版逐项相同」并退 0 —— 因为它比的是**计数表
     * 里的数字**与**表格每行列数**，压根不问「两版的章节集合是否一致」。
     * 「整节缺失」这种最严重的不同步，在它眼里完全合格。
     */
    if (wantTables) problems.push(...checkTables(root))
    if (wantSections) problems.push(...checkSections(root))
    report(problems, { counts: wantCounts, appendix: wantAppendix,
                       tables: wantTables, sections: wantSections, root })
    return
  }

  usage('需要 --check / --check-counts / --check-appendix / --check-sections / --min / --actual / --list 之一')
}

if (process.argv[1] !== undefined && process.argv[1].endsWith('doc-counts.mjs')) {
  await main(process.argv.slice(2))
}
