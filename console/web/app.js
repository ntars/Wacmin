/**
 * Wacmin 统一壳前端。
 *
 * ## 零依赖
 *
 * 不用框架。状态管理集中在四块：当前视图、配置表单、当前任务、
 * i18n 字典。用框架要引入构建步骤，对这套原生页面的收益是负的。
 *
 * ## 数据来源
 *
 * 全部来自契约（`contracts/run-report.schema.json`）定义的字段：
 *
 *   report.stages    → 阶段进度
 *   report.checks    → 校验项
 *   report.error     → 错误码与建议
 *   report.artifacts → 产物路径
 *
 * 前端**不需要为每个方向写适配** —— 这是 console 存在的意义。
 *
 * ## 容错分层（重要）
 *
 * 「读报告」与「画界面」是两件事，分别放在两个文件：
 *
 *   report-view.mjs  纯函数，把任意值收敛成安全的渲染模型，绝不抛异常
 *   app.js（本文件） 只负责把模型变成 DOM
 *
 * 这个划分不是为了好看，是因为踩过一个很隐晦的坑：早先直接在
 * `finishJob` 里 `for (const s of report.stages)`，一份
 * `stages: {...}` 或 `artifacts: [null]` 的报告会让它抛 TypeError。
 * 而 `finishJob` 是由 SSE 的 done 回调调用的 —— 抛出之后**后面所有的
 * 界面更新都不会执行**，面板永远停在「运行中」，用户看到的是一个
 * 卡死的界面，连个错误都看不到。
 *
 * 所以现在的原则是：渲染层拿到什么都不许抛，画不出来就画「画不出来」。
 *
 * ## 安全
 *
 * 所有来自后端的字符串都经 `textContent` 或显式转义写入，不用
 * `innerHTML` 拼接。日志与错误消息里可能含用户路径、安装器输出，
 * 直接插进 HTML 会有注入风险。
 */

import {
  artifactRows, checkRows, checksSummary, contractRows,
  errorBox, historyRow, pathSegments, progressText, stageRows, toText, warningRows,
} from './report-view.mjs'

const $ = (id) => document.getElementById(id)

/** 视图 ID → 方向 ID。方向视图有四个，其余是通用视图。 */
const DIRECTION_VIEWS = {
  mac2win: 'mac2win',
  exeonmac: 'exeonmac',
  win2mac: 'win2mac',
  apponwin: 'apponwin',
}

/**
 * 各方向可触发的动作。
 *
 * `needsInput: '<input-id>'` 表示参数从该输入框取（数据化表单的一部分）；
 * `needsArgs` 保留 prompt 方式给没有输入框的动作（apponwin assess 走输入框，
 * 其余不需要参数的动作直接触发）。
 */
const ACTIONS = {
  mac2win: [
    { command: 'doctor', labelKey: 'action.doctor' },
    { command: 'build', labelKey: 'action.build', needsInput: 'mac2win-project' },
  ],
  exeonmac: [
    { command: 'doctor', labelKey: 'action.doctor' },
    { command: 'version', labelKey: 'action.version' },
    { command: 'layers', labelKey: 'action.layers', args: ['list'] },
    { command: 'recipe', labelKey: 'action.recipe', args: ['list'] },
    { command: 'build', labelKey: 'action.build', needsInput: 'exeonmac-arg' },
  ],
  win2mac: [
    { command: 'doctor', labelKey: 'action.doctor' },
    { command: 'verify', labelKey: 'action.verify', needsInput: 'win2mac-arg' },
  ],
  apponwin: [
    { command: 'doctor', labelKey: 'action.doctor' },
    { command: 'assess', labelKey: 'action.assess', needsInput: 'apponwin-arg' },
    { command: 'spike', labelKey: 'action.spike' },
  ],
}

/** 当前任务的事件源，切换任务时先关掉旧的。 */
let activeSource = null
/** 当前任务的计时器。 */
let activeTimer = null
/** 当前任务的 ID，用于拼产物下载地址。 */
let currentJobId = null
/** 最近一次 doctor 的 /api/status 数据，方向矩阵的状态列由它渲染。 */
let lastStatus = null
/** 契约检查是否正在跑。按钮用 `disabled` 防重入，这里记一个自己的标记。 */
let contractBusy = false
/** 当前激活的视图 ID。 */
let activeView = 'mac2win'

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------

let dictionary = null
let currentLang = 'zh'

function loadDictionary(lang) {
  return fetch(`./i18n/${lang}.json`).then((response) => {
    if (!response.ok) throw new Error(`i18n/${lang}.json ${String(response.status)}`)
    return response.json()
  })
}

function t(key, vars) {
  let text = dictionary?.[key] ?? key
  for (const [name, value] of Object.entries(vars ?? {})) {
    text = text.replaceAll(`{${name}}`, String(value))
  }
  return text
}

/** 把静态占位文本刷新一遍（动态内容在各自渲染函数里用 t() 写）。 */
function applyStaticTexts() {
  document.documentElement.setAttribute('lang', currentLang === 'en' ? 'en' : 'zh-CN')
  document.title = t('appTitle')
  const set = (id, key, vars) => {
    const node = $(id)
    if (node) node.textContent = t(key, vars)
  }
  set('host-info', 'meta.detecting')
  set('job-title', 'job.defaultTitle')
  set('progress-text', 'job.progress.notStarted')
  set('form-count', 'form.fieldCount', { n: FIELD_DEFS.length })
  set('form-title', 'form.title')
  set('footer-text', 'footer.console')
}

async function setLanguage(lang) {
  if (lang !== 'zh' && lang !== 'en') return
  try {
    dictionary = await loadDictionary(lang)
  } catch (error) {
    console.error('i18n 加载失败', error)
    return
  }
  currentLang = lang
  try { localStorage.setItem('wacmin-lang', lang) } catch { /* 隐私模式 */ }
  applyStaticTexts()
  // 动态区域重绘
  formDirty = false
  renderConfigForm()
  renderMatrix()
  void loadHistory()
  const langButton = $('btn-lang')
  if (langButton) langButton.textContent = currentLang === 'zh' ? '文' : 'A'
  $('setting-lang').value = currentLang
}

// ---------------------------------------------------------------------------
// 主题（跟随系统 + 手动切换，token 变量表在 style.css）
// ---------------------------------------------------------------------------

function applyTheme(theme) {
  const dark = theme === 'auto'
    ? !window.matchMedia('(prefers-color-scheme: light)').matches
    : theme === 'dark'
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light')
}

function cycleTheme() {
  const current = document.documentElement.getAttribute('data-theme')
  const setting = $('setting-theme')
  let next
  if (setting.value === 'auto') next = 'dark'
  else if (setting.value === 'light') next = 'auto'
  else next = 'light'
  setting.value = next
  try { localStorage.setItem('wacmin-theme', next) } catch { /* 隐私模式 */ }
  applyTheme(next)
  void current
}

// ---------------------------------------------------------------------------
// 视图切换（左栏导航）
// ---------------------------------------------------------------------------

/**
 * 单面板模式：一次只显示一个视图。
 *
 * 契约面板有独立开关（检查按钮 / 关闭按钮），不参与这个函数 ——
 * 它的显隐由 `runContractCheck` / `closeContractPanel` 管理，否则
 * 「切到 Mac2Win 视图」会顺带把正在看的结果收掉。
 */
function showView(viewId) {
  activeView = viewId
  for (const node of document.querySelectorAll('.view')) {
    const match = node.id === `view-${viewId}`
    node.hidden = !match
    node.classList.toggle('active', match)
  }
  $('history-panel').hidden = viewId !== 'history'
}

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------

init()

async function init() {
  $('host-info').textContent = `${navigator.platform || '本机'} · ${new Date().toLocaleString()}`
  $('btn-contract').addEventListener('click', () => {
    const button = $('btn-contract')
    if (button.getAttribute('aria-disabled') === 'true') return
    void runContractCheck()
  })
  $('btn-contract-close').addEventListener('click', () => {
    const button = $('btn-contract-close')
    if (button.getAttribute('aria-disabled') === 'true') return
    closeContractPanel()
  })

  // 各方向视图内的动作按钮
  for (const button of document.querySelectorAll('.view [data-action]')) {
    const viewId = button.closest('.view')?.id.replace(/^view-/, '')
    const direction = DIRECTION_VIEWS[viewId]
    if (!direction) continue
    const action = (ACTIONS[direction] ?? []).find((a) => a.command === button.dataset.action)
    if (!action) continue
    button.addEventListener('click', () => {
      showView(direction)
      trigger(direction, action)
    })
  }

  // 设置面板（顶栏 ◐ 按钮唤起，改完自动收起）
  $('btn-theme').addEventListener('click', () => { cycleTheme() })
  $('btn-lang').addEventListener('click', () => {
    void setLanguage(currentLang === 'zh' ? 'en' : 'zh')
  })
  $('setting-theme').addEventListener('change', () => {
    const theme = $('setting-theme').value
    try { localStorage.setItem('wacmin-theme', theme) } catch { /* 隐私模式 */ }
    applyTheme(theme)
    showView('settings')
  })
  $('setting-lang').addEventListener('change', () => {
    void setLanguage($('setting-lang').value)
    showView('settings')
  })

  // 系统主题变化：只在「跟随系统」时响应
  window.matchMedia('(prefers-color-scheme: light)')
    .addEventListener('change', () => {
      if ($('setting-theme').value === 'auto') applyTheme('auto')
    })

  // 恢复偏好
  $('setting-theme').value = (() => {
    let saved = null
    try { saved = localStorage.getItem('wacmin-theme') } catch { /* 隐私模式 */ }
    return saved ?? 'auto'
  })()
  applyTheme($('setting-theme').value)

  dictionary = await loadDictionary(currentLang)
  applyStaticTexts()

  renderConfigForm()
  await loadDirections()
  await loadHistory()
  renderMatrix()
  showView('mac2win')
}

// ---------------------------------------------------------------------------
// 方向状态（/api/status 只用来刷新顶栏 meta，视图结构是静态的）
// ---------------------------------------------------------------------------

async function loadDirections() {
  try {
    const response = await fetch('./api/status')
    const data = await response.json()
    const directions = Array.isArray(data.directions) ? data.directions : []
    $('dir-count').textContent = t('nav.directionsCount', { n: String(directions.length) })

    /*
     * 各方向视图的摘要行。
     *
     * `dir-summary` 承载 doctor 的一句话结论 —— 它来自后端，可能含用户
     * 路径，必须走 `el()` 的 textContent 通道（viewport 压测覆盖此类的
     * 断行质量）。
     */
    for (const direction of directions) {
      const view = $(`view-${direction.id}`)
      if (!view) continue
      let summary = view.querySelector('.dir-summary')
      if (summary === null) {
        summary = el('div', 'dir-summary')
        view.querySelector('.panel-head')?.append(summary)
      }
      summary.textContent = toText(direction.summary)
    }

    lastStatus = data
    renderMatrix()

    $('host-info').textContent = `${navigator.platform || '本机'} · ${new Date().toLocaleString()}`
  } catch (error) {
    $('host-info').textContent = t('directions.failed', { error: String(error) })
  }
}

// ---------------------------------------------------------------------------
// 配置表单（数据化参数 + 等价命令行预览）
// ---------------------------------------------------------------------------

/**
 * 表单字段定义。
 *
 * 字段集合对应 `mac2win/src/core/config.mjs` 的 DEFAULTS 里**有 CLI 旗标
 * 或配置文件入口**的参数（23 项，不是全部 48 项 —— 其余是高级/离线档，
 * 直接走配置文件更合适，表单只做常用档的可视化）。
 *
 * `flag` 是等价命令行的旗标名；`type` 决定控件与默认值处理：
 *   string   → text 输入框，空串表示「用默认/自动推断」
 *   choice   → select，固定候选
 *   bool     → checkbox，只把 true 写进旗标（--no-verify 这类反向旗标
 *              用 negate 表达）
 */
const FIELD_DEFS = [
  { key: 'project', labelKey: 'form.project', type: 'string', flag: '-p', placeholder: './my-app（相对或绝对路径）' },
  { key: 'framework', labelKey: 'form.framework', type: 'choice', flag: '--framework', choices: ['auto', 'electron', 'nwjs', 'tauri', 'flutter', 'node', 'static'], defaultValue: 'auto' },
  { key: 'target', labelKey: 'form.target', type: 'choice', flag: '-t', choices: ['x86', 'x64', 'arm64'], defaultValue: 'x86' },
  { key: 'format', labelKey: 'form.format', type: 'choice', flag: '-f', choices: ['nsis', 'zip'], defaultValue: 'nsis' },
  { key: 'name', labelKey: 'form.name', type: 'string', flag: '--name' },
  { key: 'version', labelKey: 'form.version', type: 'string', flag: '--version' },
  { key: 'out', labelKey: 'form.out', type: 'string', flag: '-o' },
  { key: 'entry', labelKey: 'form.entry', type: 'string', flag: '--entry' },
  { key: 'frontend', labelKey: 'form.frontend', type: 'string', flag: '--frontend' },
  { key: 'build', labelKey: 'form.build', type: 'string', flag: '--build' },
  { key: 'compression', labelKey: 'form.compression', type: 'choice', flag: '--compression', choices: ['lzma', 'deflate', 'deflate64', 'store'], defaultValue: 'lzma' },
  { key: 'icon', labelKey: 'form.icon', type: 'string', flag: '--icon' },
  { key: 'runtime', labelKey: 'form.runtime', type: 'string', flag: '--runtime' },
  { key: 'runtimeSha256', labelKey: 'form.runtimeSha256', type: 'string', flag: '--runtime-sha256' },
  { key: 'alsoZip', labelKey: 'form.alsoZip', type: 'bool', flag: '--also-zip', defaultValue: false },
  { key: 'noVerify', labelKey: 'form.noVerify', type: 'bool', flag: '--no-verify', defaultValue: false, negate: true },
  { key: 'dryRun', labelKey: 'form.dryRun', type: 'bool', flag: '--dry-run', defaultValue: false },
  { key: 'keepStaging', labelKey: 'form.keepStaging', type: 'bool', flag: '--keep-staging', defaultValue: false },
  { key: 'verbose', labelKey: 'form.verbose', type: 'bool', flag: '--verbose', defaultValue: false },
  { key: 'electron', labelKey: 'form.electron', type: 'string', flag: '--electron' },
  { key: 'nwjs', labelKey: 'form.nwjs', type: 'string', flag: '--nwjs' },
  { key: 'flutterRelease', labelKey: 'form.flutterRelease', type: 'string', flag: '--flutter-release' },
  { key: 'flutterLauncher', labelKey: 'form.flutterLauncher', type: 'string', flag: '--flutter-launcher' },
]

/** 表单值的默认基线：空串 / 字段默认值。 */
function fieldDefault(field) {
  if (field.type === 'bool') return field.defaultValue ?? false
  return field.defaultValue ?? ''
}

/** 读整个表单的当前值。 */
function readFormValues() {
  const values = {}
  for (const field of FIELD_DEFS) {
    const input = $(`f-${field.key}`)
    if (!input) continue
    if (field.type === 'bool') values[field.key] = input.checked
    else values[field.key] = input.value.trim()
  }
  return values
}

/** 把值写回表单控件。 */
function writeFormValues(values) {
  for (const field of FIELD_DEFS) {
    const input = $(`f-${field.key}`)
    if (!input) continue
    const value = values[field.key] ?? fieldDefault(field)
    if (field.type === 'bool') input.checked = value === true
    else input.value = value
  }
  updatePreview(values)
}

function renderConfigForm() {
  const form = $('config-form')
  form.replaceChildren()

  // 两列网格：label 在上、控件在下，窄屏单列
  for (const field of FIELD_DEFS) {
    const cell = el('label', 'form-cell')
    cell.dataset.field = field.key
    cell.append(el('span', 'form-label', t(field.labelKey)))

    let control
    if (field.type === 'bool') {
      control = el('input', 'form-bool')
      control.type = 'checkbox'
    } else if (field.type === 'choice') {
      control = el('select', 'form-choice')
      for (const choice of field.choices) {
        const option = el('option', '', choice)
        option.value = choice
        control.append(option)
      }
    } else {
      control = el('input', 'form-text')
      control.type = 'text'
      if (field.placeholder !== undefined) control.placeholder = field.placeholder
    }
    control.id = `f-${field.key}`
    control.setAttribute('aria-label', t(field.labelKey))
    control.addEventListener('input', () => {
      formDirty = true
      updatePreview(readFormValues())
    })
    if (field.type !== 'choice') control.addEventListener('change', () => {
      formDirty = true
      updatePreview(readFormValues())
    })
    cell.append(control)
    form.append(cell)
  }

  $('form-count').textContent = t('form.fieldCount', { n: String(FIELD_DEFS.length) })
  $('btn-form-apply').textContent = t('form.apply')
  $('btn-form-reset').textContent = t('form.reset')
  $('btn-form-apply').addEventListener('click', onFormApply)
  $('btn-form-reset').addEventListener('click', onFormReset)

  // 恢复已保存的偏好（localStorage），没有就全默认
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem('wacmin-mac2win-form') ?? '{}') } catch { saved = {} }
  writeFormValues(saved)
}

let formDirty = false

function onFormApply() {
  const values = readFormValues()
  try { localStorage.setItem('wacmin-mac2win-form', JSON.stringify(values)) } catch { /* 隐私模式 */ }
  formDirty = false
  const saved = $('form-saved')
  saved.textContent = t('form.saved')
  setTimeout(() => { saved.textContent = '' }, 2000)
}

function onFormReset() {
  const defaults = {}
  for (const field of FIELD_DEFS) defaults[field.key] = fieldDefault(field)
  writeFormValues(defaults)
  formDirty = true
}

/**
 * 等价命令行预览。
 *
 * 门禁语义：预览只是**给人看**的，`trigger` 实际发的是表单字段值转成的
 * args 数组 —— 预览里的 `--flag value` 顺序与 trigger 生成的 args 一致，
 * 所以「你在表单里配了什么」与「实际跑了什么」永远同源，不存在两套口径。
 */
function updatePreview(values) {
  const parts = ['mac2win', 'build']
  for (const field of FIELD_DEFS) {
    const raw = values[field.key]
    if (field.type === 'bool') {
      if (raw === true && !field.negate) parts.push(field.flag)
      continue
    }
    if (raw === '' || raw === undefined) continue
    if (field.flag?.startsWith('-') && field.flag.length === 2) {
      parts.push(field.flag, raw)
    } else {
      parts.push(field.flag, raw)
    }
  }
  $('cmd-preview').textContent = parts.join(' ')
}

// ---------------------------------------------------------------------------
// 触发任务
// ---------------------------------------------------------------------------

async function trigger(directionId, action) {
  let args = [...(action.args ?? [])]

  if (action.needsInput !== undefined) {
    const input = $(action.needsInput)
    const value = input?.value.trim() ?? ''
    if (value !== '') args = [value]
  }

  // mac2win build 的表单字段值并入 args（等价命令行预览同源）
  if (directionId === 'mac2win' && action.command === 'build') {
    const values = readFormValues()
    for (const field of FIELD_DEFS) {
      const raw = values[field.key]
      if (field.type === 'bool') {
        if (raw === true && !field.negate) args.push(field.flag)
        continue
      }
      if (raw === '' || raw === undefined) continue
      args.push(field.flag, raw)
    }
  }

  const title = `${directionId} ${action.command}${args.length > 0 ? ` ${args.join(' ')}` : ''}`
  resetJobPanel(t('job.defaultTitle'))
  $('job-title').textContent = title

  let payload
  try {
    const response = await fetch('./api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction: directionId, command: action.command, args }),
    })
    payload = await response.json()
  } catch (error) {
    appendLog(t('log.requestFailed', { error: String(error) }))
    setJobStatus('fail', t('log.cannotStart'))
    return
  }

  if (payload.ok !== true) {
    appendLog(t('log.unknownError', { error: String(payload.error ?? '?') }))
    setJobStatus('fail', t('log.cannotStart'))
    return
  }

  markRunning(directionId, true)
  setJobStatus('running', t('job.status.running'))
  subscribe(payload.jobId)
}

// ---------------------------------------------------------------------------
// 任务面板
// ---------------------------------------------------------------------------

function resetJobPanel(title) {
  currentJobId = null
  $('job-panel').hidden = false
  $('job-title').textContent = title
  setJobStatus('running', t('job.status.preparing'))
  $('progress-fill').style.width = '0%'
  $('progress-fill').className = 'progress-fill'
  $('progress-text').textContent = t('job.progress.notStarted')
  $('progress-time').textContent = ''
  // 清掉上一个任务记下的阶段标题，否则新任务会显示旧任务的名字
  liveStageTitles.clear()
  $('stages').replaceChildren()
  $('checks').replaceChildren()
  $('checks-wrap').hidden = true
  $('log').textContent = ''
  $('result').hidden = true
  $('result').replaceChildren()

  /*
   * 自动展开日志。
   *
   * 日志默认折叠（`<details>` 不带 open）是为了看历史报告时不被大段
   * 输出淹没。但**任务正在跑**的时候正好相反：用户最想看的就是它 ——
   * 阶段列表只能说明「走到第几步」，卡在哪、为什么慢、报了什么错，
   * 全在日志里。折叠着等于把唯一能判断「是死是活」的信息藏起来。
   *
   * 只在新任务开始时展开，任务结束后不动：失败时用户正需要看它，
   * 成功后想收起就自己收，不要替用户决定。
   */
  $('log-wrap').open = true

  if (activeSource !== null) {
    activeSource.close()
    activeSource = null
  }
  if (activeTimer !== null) {
    clearInterval(activeTimer)
    activeTimer = null
  }

  const startedAt = Date.now()
  activeTimer = setInterval(() => {
    $('progress-time').textContent = `${((Date.now() - startedAt) / 1000).toFixed(1)}s`
  }, 100)

  $('job-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function subscribe(jobId) {
  currentJobId = jobId
  const source = new EventSource(`./api/job/${jobId}/events`)
  activeSource = source

  source.addEventListener('start', (event) => {
    const data = JSON.parse(event.data)
    appendLog(t('log.start', { direction: data.direction, command: data.command }))
  })

  source.addEventListener('log', (event) => {
    const data = JSON.parse(event.data)
    appendLog(data.text)
  })

  /*
   * 阶段进度。
   *
   * 构建动辄几十秒（mac2win 打一个大载荷 20 秒以上，exeonmac 静默安装
   * 更久），只显示「转圈 + 计时」会让人怀疑是不是卡死了。服务端从各
   * 方向的日志里认出 `▸ [3/8] 准备运行时` 这类标记后推过来，这里把
   * 进度条推到对应比例，并把已经走过的阶段画出来。
   *
   * 进度按「已开始」算而不是「已完成」：进入第 3 阶段时进度是 2/8 到
   * 3/8 之间，取 (index-1)/total 更诚实 —— 第 3 步还没干完。
   */
  source.addEventListener('stage', (event) => {
    const data = JSON.parse(event.data)
    const { index, total, title } = data
    if (!Number.isInteger(index) || !Number.isInteger(total) || total <= 0) return

    const ratio = Math.max(0, Math.min(1, (index - 1) / total))
    $('progress-fill').style.width = `${(ratio * 100).toFixed(1)}%`
    $('progress-text').textContent = t('job.progress.step', { i: String(index), t: String(total), title: String(title ?? '') })

    renderLiveStages(index, total, title)
  })

  source.addEventListener('done', (event) => {
    const data = JSON.parse(event.data)
    finishJob(data)
    source.close()
    activeSource = null
  })

  source.onerror = () => {
    /*
     * SSE 断线时浏览器会自动重连。但任务结束后服务端会主动关闭连接，
     * 这时重连没有意义 —— 若已经拿到结果就忽略。
     */
    if (activeSource === null) return
    appendLog(t('log.reconnecting'))
  }
}

function finishJob(result) {
  if (activeTimer !== null) {
    clearInterval(activeTimer)
    activeTimer = null
  }
  markRunning(null, false)

  /*
   * result 本身也当不可信处理：SSE 的 data 是 JSON.parse 出来的，
   * 服务端将来改结构这里就会拿到 undefined。
   */
  const payload = (typeof result === 'object' && result !== null) ? result : {}
  const report = payload.report ?? null
  const ok = payload.ok === true

  /*
   * 历史列表在任何结局下都要刷新。
   *
   * 早先这行在下面的 `report === null` 早返回之后，于是「任务失败且
   * 没拿到报告」这类最需要回看的情况反而不出现在历史里 —— 而它恰恰
   * 是用户最想点开看看发生了什么的一条。
   */
  void loadHistory()

  setJobStatus(ok ? 'ok' : 'fail', ok ? t('job.status.ok') : t('job.status.fail'))
  $('progress-fill').style.width = '100%'
  $('progress-fill').className = `progress-fill ${ok ? 'ok' : 'fail'}`

  if (report === null) {
    $('progress-text').textContent = t('job.progress.noReport')
    renderResult({ ...payload, ok, report: null })
    return
  }

  renderStages(report)
  renderChecks(report)
  renderResult({ ...payload, ok, report })

  $('progress-text').textContent = progressText(report, payload.durationMs)
}

function setJobStatus(kind, text) {
  const badge = $('job-status')
  badge.className = `badge ${kind}`
  badge.textContent = text
}

function markRunning(directionId, running) {
  for (const node of document.querySelectorAll('.nav-item')) {
    const match = running && DIRECTION_VIEWS[node.dataset.view] === directionId
    node.classList.toggle('running', match)
  }
  const card = $(`view-${directionId}`)
  if (card) card.classList.toggle('running', running === true)
}

// ---------------------------------------------------------------------------
// 渲染：阶段
// ---------------------------------------------------------------------------
//
// 这里开始只做「模型 → DOM」。所有对不可信数据的判断都在
// report-view.mjs 里，已由单测覆盖。

function renderStages(report) {
  const container = $('stages')
  container.replaceChildren()

  for (const stage of stageRows(report)) {
    const row = el('div', `stage ${stage.status}`)
    row.append(
      el('span', 'stage-mark', stage.mark),
      el('span', 'stage-name', stage.name),
      el('span', 'stage-time', stage.time),
    )
    if (stage.message !== null) {
      row.append(el('span', 'stage-msg', stage.message))
    }
    container.append(row)
  }
}

/**
 * 实时画阶段列表（任务还没结束时）。
 *
 * 与 renderStages 的区别：那边渲染的是**报告里的**阶段（带耗时、状态、
 * 错误码），这边只能根据「日志里出现过第几步」推断。所以：
 *
 *   - 之前的阶段标 ✓（已经走过）
 *   - 当前这一步标 ⟳（正在做）
 *   - 之后的阶段不画 —— 那时还不知道总共有没有这些阶段，
 *     画出来一堆灰条反而更乱
 *
 * 任务结束后 finishJob 会用真实报告整个重绘一遍，这里的临时状态
 * 自然被替换掉。
 */
function renderLiveStages(current, total, currentTitle) {
  const container = $('stages')
  container.replaceChildren()

  // 先记下当前标题，再画：否则画到当前行时 map 里还没有它
  liveStageTitles.set(current, currentTitle)

  /*
   * 只知道「现在是第 current 步、共 total 步」，前面每一步的标题
   * 从日志里出现过的那行取。没出现过的（比如跳步）就不画标题，
   * 只留空 —— 比编一个名字诚实。
   */
  for (let index = 1; index <= current; index += 1) {
    const isCurrent = index === current
    const row = el('div', `stage ${isCurrent ? 'running' : 'ok'}`)
    row.append(
      el('span', 'stage-mark', isCurrent ? '⟳' : '✓'),
      el('span', 'stage-name', liveStageTitles.get(index) ?? ''),
      el('span', 'stage-time', ''),
    )
    container.append(row)
  }
  void total
}

/** 已见过的阶段标题：序号 → 标题。用于把走过的阶段补上名字。 */
const liveStageTitles = new Map()

// ---------------------------------------------------------------------------
// 渲染：校验项
// ---------------------------------------------------------------------------

function renderChecks(report) {
  const summary = checkRows(report)
  if (!summary.present) {
    $('checks-wrap').hidden = true
    return
  }

  $('checks-wrap').hidden = false
  $('checks-summary').textContent = checksSummary(summary)

  const container = $('checks')
  container.replaceChildren()
  for (const check of summary.rows) {
    const row = el('div', `check ${check.passed ? 'ok' : 'fail'}`)
    row.append(
      el('span', 'check-mark', check.mark),
      el('span', 'check-name', check.name),
      el('span', 'check-detail', check.detail),
    )
    container.append(row)
  }
}

// ---------------------------------------------------------------------------
// 渲染：结果
// ---------------------------------------------------------------------------

function renderResult(result) {
  const container = $('result')
  container.hidden = false
  container.replaceChildren()

  const report = (typeof result.report === 'object' && result.report !== null)
    ? result.report
    : null

  const box = errorBox(report)
  if (box !== null) {
    const node = el('div', 'error-box')
    node.append(
      el('span', 'error-code', box.code),
      el('span', 'error-msg', box.message),
    )
    if (box.hint !== null) {
      node.append(el('span', 'error-hint', `→ ${box.hint}`))
    }
    container.append(node)
  }

  container.append(resultLine(t('result.exitCode'), toText(result.exitCode), result.ok === true ? 'ok' : 'fail'))
  container.append(resultLine(t('result.duration'), `${toText(result.durationMs)}ms`))

  if (result.timedOut === true) {
    container.append(resultLine(t('result.timedOut'), t('result.timedOutYes'), 'fail'))
  }

  for (const artifact of artifactRows(report)) {
    const row = resultLine(t('result.artifact'), artifact.path)
    /*
     * 下载链接用「任务 ID + 序号」，不传路径。
     *
     * 传路径会开出一个任意文件读取接口 —— 任何能访问这个端口的东西
     * 都能读 ~/.ssh/id_rsa。用序号让服务端从自己记录的报告里取路径，
     * 攻击面收敛成「只能下载本次真实产出过的文件」。
     *
     * usable 为假时不给链接：路径为空或不是字符串时，服务端只会回
     * 404，点了没反应比没有按钮更让人困惑。
     */
    if (artifact.usable && currentJobId !== null) {
      const link = el('a', 'btn btn-ghost download', t('download'))
      link.href = `./api/artifact/${currentJobId}/${String(artifact.index)}`
      link.setAttribute('download', '')
      row.append(link)
    }
    container.append(row)
  }

  for (const warning of warningRows(report)) {
    container.append(resultLine(t('result.warning'), warning))
  }
}

function resultLine(key, value, kind = '') {
  const row = el('div', 'result-line')
  row.append(
    el('span', 'result-key', key),
    el('span', `result-val ${kind}`.trim(), value),
  )
  return row
}

// ---------------------------------------------------------------------------
// 契约检查
// ---------------------------------------------------------------------------

/**
 * 跑一次契约检查。
 *
 * ## 焦点约定（与 `scripts/viewport-check.mjs` 的键盘链路对齐）
 *
 * 契约面板是页面上**第一个**可聚焦区域（放在 `<main>` 顶部，
 * `tabindex="-1"` 可被程序化聚焦但不进 Tab 序列）。检查结束后把焦点
 * 交进面板本身：读屏能感知内容变化，键盘按 Tab 一次就到「关闭」，
 * 关闭后再把焦点交回触发按钮。触发按钮与面板同处一个区域，
 * 来回移动不需要穿越整个页面。
 *
 * 防重入用 `disabled`（检查期间按钮不可再触发，读屏会念「不可用」），
 * 焦点去向由面板的 `focus()` 显式接管，不依赖按钮保持可聚焦。
 */
async function runContractCheck() {
  if (contractBusy) return
  contractBusy = true

  const panel = $('contract-panel')
  const body = $('contract-body')
  const button = $('btn-contract')
  const closeButton = $('btn-contract-close')
  /*
   * 顺序：`hidden` 必须在 `focus()` 之前改完。
   *
   * 按钮在面板里——若先 focus 后 hidden，浏览器在面板消失的瞬间会把
   * 焦点重分配，可能落回 body（headless 实测）。`focus()` 是同步的，
   * 把属性变更全部做完再搬焦点，焦点就不会被中间状态截胡。
   */
  closeButton.hidden = false
  panel.hidden = false
  body.replaceChildren(el('div', 'loading', t('contract.loading')))
  button.setAttribute('aria-disabled', 'true')
  closeButton.setAttribute('aria-disabled', 'true')
  button.focus()

  try {
    const response = await fetch('./api/contract')
    const result = await response.json()
    renderContract(result)
  } catch (error) {
    body.replaceChildren(el('div', 'loading', t('contract.failed', { error: String(error) })))
  } finally {
    contractBusy = false
    button.setAttribute('aria-disabled', 'false')
    closeButton.setAttribute('aria-disabled', 'false')
  }

  // 结果已经在 DOM 里，焦点交给面板本身（tabindex="-1"，不进 Tab 序列）
  panel.focus()
}

/** 收起契约面板，并把焦点交回触发它的按钮。 */
function closeContractPanel() {
  /*
   * 焦点顺序（与 headless 实测焦点行为对齐）：
   *   1. 把触发按钮 `tabindex="-1"` —— 面板还在时先拿到焦点，
   *      后续属性变更不再触发迁移
   *   2. 收面板、收关闭按钮
   *   3. 切视图（`showView` 会隐藏其它 view；本视图无 `.view` 类）
   *   4. 把 tabindex 改回 0，再 focus 一次 —— 兜底 `hidden` 触发的迁移
   */
  $('btn-contract').focus()
  $('contract-panel').hidden = true
  $('btn-contract-close').hidden = true
  showView('mac2win')
  $('btn-contract').focus()
}

function renderContract(result) {
  const body = $('contract-body')
  body.replaceChildren()

  const blocks = contractRows(result)
  if (blocks.length === 0) {
    body.replaceChildren(el('div', 'loading', t('contract.none')))
    return
  }

  for (const entry of blocks) {
    const block = el('div', 'contract-dir')

    const head = el('div', 'contract-dir-head')
    head.append(
      el('span', 'check-mark', entry.ok ? '✓' : '✗'),
      el('span', '', entry.direction),
    )
    block.append(head)

    for (const scenario of entry.scenarios) {
      const row = el('div', 'contract-scenario')
      row.append(
        el('span', 'check-mark', scenario.ok ? '✓' : '✗'),
        el('span', '', scenario.name),
      )
      block.append(row)

      for (const problem of scenario.problems) {
        block.append(el('div', 'contract-problem',
          `[${problem.check}] ${problem.detail}`))
      }
    }
    body.append(block)
  }
}

// ---------------------------------------------------------------------------
// 方向矩阵（6 方向：3 宿主 × 2 目标）
// ---------------------------------------------------------------------------

/**
 * 矩阵的行是**能力方向**（宿主平台 → 目标平台），不是模块。
 * 每个格子引用能承载它的模块：
 *
 *   macOS → Windows   : mac2win
 *   macOS → (运行 exe): exeonmac
 *   Windows → macOS   : win2mac（验证需回 macOS）
 *   Windows → (运行 .app): apponwin（评估，实验性）
 *   Linux → Windows   : mac2win 的 linux 宿主分支
 *   Linux → macOS     : 无模块承载（未建）
 *
 * 状态来自 /api/status（doctor 的 ok 与 complete），诚实原则：
 * 本机环境不具备的一律标「未验证」，绝不标「通过」。
 *
 * `lastStatus` 声明在文件前部（触发任务一节之上），这里只做读取。
 */
const MATRIX_ROWS = [
  { host: 'macOS', guest: 'Windows', module: 'mac2win', noteKey: 'matrix.builds' },
  { host: 'macOS', guest: 'Windows exe', module: 'exeonmac', noteKey: 'matrix.runs' },
  { host: 'Windows', guest: 'macOS', module: 'win2mac', noteKey: 'matrix.verification' },
  { host: 'Windows', guest: 'macOS app', module: 'apponwin', noteKey: 'matrix.assess' },
  { host: 'Linux', guest: 'Windows', module: 'mac2win', noteKey: 'matrix.linuxHost' },
  { host: 'Linux', guest: 'macOS', module: null, noteKey: 'matrix.none' },
]

function renderMatrix() {
  const table = $('matrix-table')
  table.replaceChildren()

  const headRow = el('tr')
  for (const label of [t('matrix.host'), t('matrix.guest'), t('matrix.tool'), t('matrix.status')]) {
    const th = el('th')
    th.textContent = label
    headRow.append(th)
  }
  table.append(headRow)

  for (const row of MATRIX_ROWS) {
    const tr = el('tr')
    const hostTd = el('td')
    hostTd.textContent = row.host
    tr.append(hostTd)
    const guestTd = el('td')
    guestTd.textContent = row.guest
    tr.append(guestTd)
    const toolTd = el('td')
    toolTd.textContent = row.module ?? '—'
    tr.append(toolTd)

    const statusTd = el('td')
    if (row.module === null) {
      statusTd.className = 'matrix-unverified'
      statusTd.textContent = t('matrix.none')
    } else {
      const entry = lastStatus?.directions?.find((d) => d.id === row.module)
      const ok = entry?.ok === true
      const complete = entry?.complete !== false
      const cls = ok && complete ? 'matrix-ready' : ok ? 'matrix-partial' : 'matrix-unverified'
      const text = ok && complete ? t('matrix.ready') : ok ? t('matrix.partial') : t('matrix.unverified')
      statusTd.className = cls
      statusTd.textContent = text
      if (entry && entry.summary) statusTd.title = String(entry.summary)
    }
    tr.append(statusTd)
    table.append(tr)
  }

  $('matrix-note').textContent = t('matrix.note')
}

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------

/**
 * 创建元素。
 *
 * 第三个参数是文本内容 —— 不用 innerHTML。后端来的字符串可能含用户路径、
 * 安装器输出，拼接进 HTML 会有注入风险。
 *
 * ## 为什么走 `writeText` 而不是直接 `textContent`
 *
 * 报告里的路径是长串，`overflow-wrap: anywhere` 会在任意字符间硬断
 * （实测 `Elec|tron`、`dir|ectory`）。`writeText` 在 `/` `\` `-` 之后插入
 * `<wbr>`，让浏览器优先在天然边界断行。复制时 `<wbr>` 不进剪贴板，
 * 原文不受影响（`report-view.mjs` 的 `pathSegments` 有实测说明）。
 */
function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className !== '') node.className = className
  if (text !== undefined) writeText(node, text)
  return node
}

/**
 * 往元素里写文本，在路径分隔符后可断行。
 *
 * 只用 `Text` 节点与 `<wbr>` 元素，不碰 `innerHTML` —— 任何来自后端的
 * 字符都只是文本内容，没有注入面。
 *
 * ## 为什么是 export
 *
 * 它是全页**唯一**往 DOM 写长篇文本的入口，因此也是「断行质量」唯一的
 * 判定点。`viewport-check.mjs` 的压测会 import 本函数来造压测节点，
 * 而不是自己另写一份等价逻辑 —— 否则压测量的是压测自己的实现，产品
 * 代码改坏了它照样绿。实测过：把这里退回 `textContent`，用自写逻辑的
 * 压测仍报「断在词中间 0 处」。
 */
export function writeText(node, text) {
  const value = String(text)
  for (const segment of pathSegments(value)) {
    node.append(document.createTextNode(segment.text))
    if (segment.breakAfter) node.append(document.createElement('wbr'))
  }
}

/** 追加日志，自动滚到底。 */
function appendLog(text) {
  const log = $('log')
  log.textContent += text
  // 只在用户没有往上翻时才自动滚到底
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60
  if (nearBottom) log.scrollTop = log.scrollHeight
}

// ---------------------------------------------------------------------------
// 历史
// ---------------------------------------------------------------------------

/**
 * 拉取并渲染历史记录。
 *
 * 刷新页面不该丢掉刚才的结果 —— 这是看板相对终端的核心优势。
 * 服务端只保留最近 20 条、5 分钟内的任务。
 */
async function loadHistory() {
  let items
  try {
    const response = await fetch('./api/history')
    const data = await response.json()
    items = Array.isArray(data.items) ? data.items : []
  } catch {
    return
  }

  // 左栏导航上的计数
  $('history-count').textContent = items.length > 0 ? String(items.length) : ''
  $('history-count-panel').textContent = t('history.count', { n: String(items.length) })

  const panel = $('history-panel')
  if (activeView === 'history') panel.hidden = items.length === 0
  else panel.hidden = true

  const body = $('history-body')
  body.replaceChildren()

  for (const item of items) {
    /*
     * 全部经 historyRow 收敛：服务端算好的摘要也可能缺字段（旧版本
     * 任务、序列化异常）。早先这里直接 `new Date(item.startedAt)`，
     * startedAt 缺失时显示成 `NaN:NaN:NaN` —— 行还在，但读不出时间。
     */
    const view = historyRow(item)
    const row = el('div', `history-row ${view.ok ? 'ok' : 'fail'}`)
    row.append(
      el('span', 'check-mark', view.ok ? '✓' : '✗'),
      el('span', 'history-label', view.label),
      el('span', 'history-time', view.clock),
      el('span', 'history-meta', view.meta),
    )

    /*
     * 点一下重新订阅那条任务的报告（服务端保留 5 分钟）。
     *
     * ## 为什么还要 keydown 与 tabindex
     *
     * 这一行是 `<div>` + `click` —— 鼠标能用，**键盘用户完全够不到**：
     * div 不进 Tab 序列，回车也不触发 click。用 Tab 浏览的用户看到
     * 历史里有一行却打不开，也不知道为什么。
     *
     * 做成真正的 `<button>` 会带上按钮语义，但历史行是一整条带四段
     * 文本的列表项，套按钮标签后读屏会念成「按钮 mac2win build
     * 13:43:42 37719ms 1 个产物」，反而更难懂。所以保留 div，补上：
     *
     *   - `tabindex="0"`：进 Tab 序列
     *   - `role="button"`：告诉读屏这是个可操作元素
     *   - 回车与空格：两种键都该触发（原生按钮就是如此）
     *
     * 空格必须 `preventDefault`，否则页面会同时向下滚动。
     */
    const jobId = typeof item === 'object' && item !== null ? item.jobId : undefined
    if (typeof jobId === 'string' && jobId !== '') {
      const replay = () => { replayJob({ ...item, jobId }) }
      row.tabIndex = 0
      row.setAttribute('role', 'button')
      row.addEventListener('click', replay)
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          replay()
        }
      })
    }
    body.append(row)
  }
}

/**
 * 回看一条历史任务的完整报告。
 *
 * 用 SSE 补订阅：服务端对已完成的任务会立刻回放 done 事件。
 * 这样不用额外做一个「取报告」的接口。
 *
 * @param {object} item 历史条目
 */
function replayJob(item) {
  const view = historyRow(item)
  /*
   * resetJobPanel 会清空 currentJobId，但紧接着 subscribe 又把它设回来。
   * 顺序不能反 —— 先 reset 再 subscribe，才能保证拿到的是这条任务的 ID
   * 而不是上一条的（否则「回看 A 却下载到 B 的产物」）。
   */
  showView('mac2win')
  resetJobPanel(view.label)
  $('job-title').textContent = `${view.label}${t('job.replaySuffix')}`
  setJobStatus('running', t('job.status.replay'))
  subscribe(item.jobId)
}
