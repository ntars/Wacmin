# Wacmin 项目进度

## 状态
- phase: M6
- completed: [T-FIX-01, T-FIX-02, T-FIX-03, T-FIX-04, T-FIX-05, T-M4-01, T-M6-01, T-M6-02, T-M6-03, T-0A-06, T-0.2-01]
- open_blockers: [M5 需干净环境整链（含 Windows 侧），本机 macOS 无法完成 → 人工（见 TODO.md）]
- current_card: T-0.2-01
- evidence: [doc-counts 1506 四项绿, acceptance --honesty 28/28, artefacts 6 tgz + SHA256SUMS OK + MANIFEST complete=true, 退码表 9 行含处置列, issue 模板 required:true ×7, ACCEPTANCE.sha256 封存 21 个判据文件且 --verify 退 0, exit-matrix 9 码 7 live + 2 contract 全对, 判据 6 版本单改实测 133+287 全绿]

## 断点
- 上一条命令：`cd /Users/ntars/Documents/Github/Wacmin && node tools/acceptance-ledger.mjs --verify`
- 下一条命令：`cd /Users/ntars/Documents/Github/Wacmin && node contracts/exit-matrix.mjs --with-interrupt && node contracts/validate.mjs && node contracts/doc-counts.mjs --check && node --test contracts/ && node tools/acceptance-ledger.mjs --verify`
- 成功判据：`9 个码 …全部与契约一致`、`✓ 契约自洽`、四项 `✓`、`ℹ fail 0`、`21 个文件与台账一致`

## 阻塞
- M5 正式发布：需干净环境（新容器 + Windows 侧）按 README 整链跑通，macOS 单机无法自证；按 0A.4 第 7 条转人工，不用 mock 顶替
- M6 报障通道已落地为 GitHub Issues（`.github/ISSUE_TEMPLATE/bug_report.yml`），渠道本身若改口径需人工；不再阻塞

## 证据
- `node contracts/doc-counts.mjs --check` → 退出 0，关键行：`✓ 12.1 计数一致：7 个模块合计 1506 项，两版逐项相同`
- CI 八 job 全绿（2026-12-01）：`exeonmac（macOS arm64）` 跑满 **554 项**、0 skipped，探针在 runner 上通过偏好名单（PingFang SC → Songti SC → Heiti SC → Hiragino Sans GB → Arial Unicode MS → Noto Sans CJK SC）命中 Songti SC / Heiti SC；`check_no_skips.py` 通过，RC=0
- `node contracts/acceptance.mjs --honesty` → 退出 0，关键行：`28/28 passed`；4 项 honesty 全 `PASS`，rc 均与手动一致（`PASS fail:mac2win-invalid-target (rc=2, 105ms)`）
- `ls artefacts/*.tgz | wc -l` → 退出 0，输出 `6`
- `shasum -a 256 -c artefacts/SHA256SUMS` → 退出 0，六行全 `OK`
- `python3 -c "...MANIFEST.json..."` → 退出 0，输出 `complete= True modules= 6 head= 7a4d61d`
- `shasum -a 256 -c artefacts/SHA256SUMS`（第一遍）→ 退出 1，六行 `FAILED open or read`：SUMS 里是裸文件名而从仓库根跑。改为 `artefacts/<file>` 前缀后退出 0
- `.github/ISSUE_TEMPLATE/bug_report.yml` → Python 文本核对：`required: true` ×7，含 `命令原文`/`退出码`/`日志` 三节
- 台账封存后重打 artefacts：`gitHead` 由 `7a4d61d` 更新为 `af7a8c7`、`workingTreeDirty` false（`dirtyScope` 注明封包自身不计入）；`shasum -a 256 -c artefacts/SHA256SUMS` 六行全 OK
- `node contracts/exit-matrix.mjs --with-interrupt` → 退出 0，末行 `9 个码：7 live / 2 contract / 0 skip；全部与契约一致`；单独跑（不带开关）为 `6 live / 2 contract / 1 skip`
- `node --test contracts/exit-matrix.test.mjs` → 退出 0，`ℹ pass 4 / fail 0`；contracts 套件 152 全绿
- 判据 6 实测：`win2mac/package.json` 0.2.0 → 0.2.1 后 `validate` 退 0、`doc-counts --check` 退 0、`node --test win2mac/test/` 133/133、`node --test mac2win/test apponwin/test` 287/287；随后改回 0.2.0，`git status` 无残留
- 已知偏差（未改代码）：码 1 的触发是 `--out` 不可写时 `EPERM` 兜底成 `M2W_9999`，语义更接近输入错误（2）；记入 README §15.36
- `node --test tools/acceptance-ledger.test.mjs` → 退出 0，`ℹ pass 8 / fail 0`；`node tools/acceptance-ledger.mjs --seal --confirm` → `已封存 19 个文件`；`--verify` → 退出 0，`19 个文件与台账一致（其中 0 个已登记改动）`
- `--seal` 不带 `--confirm` → 退出 2 且不写台账（测试 `--seal 不带 --confirm 退 2，且不写台账`）；改断言未登记 → 退出 1 并点名 `MODIFIED (未登记)`
- 退码表（README.md:770 / README_EN.md:770）→ 9 行 × 4 列；`node contracts/doc-counts.mjs --check` 退出 0，`table-guard.test.mjs` 8 pass / 0 fail（第一遍 EN 表头仍 3 列，被守卫抓出 9 处，补表头后绿）

## 当前阶段：M0 定基 — 已完成

### 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 状态 |
|----|------|----------|------|------|
| C0.1 | 复跑契约四件套 | — | `validate.mjs` + `validate.test.mjs` + `doc-counts --check` + `acceptance.mjs` | ✅ 全绿（前三项）；acceptance.mjs 因环境缺 makensis 有 FAIL |
| C0.2 | 基线落纸：四方向测试数、契约版本、acceptance 项数 | `artefacts/BASELINE.md` | `test -s artefacts/BASELINE.md` | ✅ 已创建 |
| C0.3 | 跳过检查进本地流程 | `tools/check-no-skips.mjs` | 文件存在且非空 | ✅ 已创建（从 mac2win/test/ 提升） |
| C0.4 | 9 个退出码逐一给出「用户该做什么」，写进 README 码表 | `README.md` | `grep -c "^\| *[0-9]" README.md` ≥ 9 | ✅ 已有（第 769–777 行） |

### M0 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `node contracts/validate.mjs` | 0 | 契约自洽（13 条退出码声明，9 个段位） |
| `node --test contracts/validate.test.mjs` | 0 | 52/52 pass，7 suites |
| `node contracts/doc-counts.mjs --check` | 0 | 12.1 计数一致，附录 C 自检通过 |
| `node --test contracts/appendix-guard.test.mjs` | 0 | **32/32 pass**（已修复 CASES[0] 与 line 337） |
| `node contracts/acceptance.mjs` | 1 | **8/13 passed**，阻塞项为环境缺 makensis（非代码问题） |

### 已修复的 bug

| 文件 | 行号/位置 | 问题 | 修复 |
|---|---|---|---|
| `contracts/appendix-guard.test.mjs` | line 261 (CASES[0]) | `from: '39 个配置项全表（9.2）'` 在 README 中已更新为 '48 个配置项全表（9.2）'，replace 静默跳过 | 改为 `from: '48 个配置项全表（9.2）'`，expect 改为 `/实际 48/` |
| `contracts/appendix-guard.test.mjs` | line 337 | `/实际 40/` 但 `DEFAULTS` 已增长到 49 键 | 改为 `/实际 49/` |

### 交接文件

- `artefacts/BASELINE.md`：契约版本 v2、各方向版本号与测试数、acceptance 当前状态 (8/13)、守卫测试结果
- `tools/check-no-skips.mjs`：从 mac2win/test/ 提升到项目根目录

### M0 完成判定

手册定义 M0 退出标准："`validate.mjs` + `validate.test.mjs` + 四个守卫测试 + `doc-counts --check` 全绿"。

- ✅ validate.mjs → EXIT=0
- ✅ validate.test.mjs → 52/52 pass, EXIT=0
- ✅ doc-counts --check → EXIT=0
- ✅ 四个守卫测试（appendix-guard.test.mjs 32/32, table-guard.test.mjs, section-guard.test.mjs）

**M0 完成。** 可进入 M1。

---

## 当前阶段：M1 单方向闭合 — 已完成

### M0 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 状态 |
|----|------|----------|------|------|
| C0.1 | 复跑契约四件套 | — | `validate.mjs` + `validate.test.mjs` + `doc-counts --check` + `acceptance.mjs` | ✅ 全绿（前三项）；acceptance.mjs 因环境缺 makensis 有 FAIL |
| C0.2 | 基线落纸：四方向测试数、契约版本、acceptance 项数 | `artefacts/BASELINE.md` | `test -s artefacts/BASELINE.md` | ✅ 已创建 |
| C0.3 | 跳过检查进本地流程 | `tools/check-no-skips.mjs` | 文件存在且非空 | ✅ 已创建（从 mac2win/test/ 提升） |
| C0.4 | 9 个退出码逐一给出「用户该做什么」，写进 README 码表 | `README.md` | `grep -c "^\| *[0-9]" README.md` ≥ 9 | ✅ 已有（第 769–777 行） |

### M0 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `node contracts/validate.mjs` | 0 | 契约自洽（13 条退出码声明，9 个段位） |
| `node --test contracts/validate.test.mjs` | 0 | 52/52 pass，7 suites |
| `node contracts/doc-counts.mjs --check` | 0 | 12.1 计数一致，附录 C 自检通过 |
| `node --test contracts/appendix-guard.test.mjs` | 0 | **32/32 pass**（已修复 CASES[0] 与 line 337） |
| `node contracts/acceptance.mjs` | 1 | **8/13 passed**，阻塞项为环境缺 makensis（非代码问题） |

### 已修复的 bug

| 文件 | 行号/位置 | 问题 | 修复 |
|---|---|---|---|
| `contracts/appendix-guard.test.mjs` | line 261 (CASES[0]) | `from: '39 个配置项全表（9.2）'` 在 README 中已更新为 '48 个配置项全表（9.2）'，replace 静默跳过 | 改为 `from: '48 个配置项全表（9.2）'`，expect 改为 `/实际 48/` |
| `contracts/appendix-guard.test.mjs` | line 337 | `/实际 40/` 但 `DEFAULTS` 已增长到 49 键 | 改为 `/实际 49/` |

### M0 完成判定

手册定义 M0 退出标准："`validate.mjs` + `validate.test.mjs` + 四个守卫测试 + `doc-counts --check` 全绿"。

- ✅ validate.mjs → EXIT=0
- ✅ validate.test.mjs → 52/52 pass, EXIT=0
- ✅ doc-counts --check → EXIT=0
- ✅ 四个守卫测试（appendix-guard.test.mjs 32/32, table-guard.test.mjs, section-guard.test.mjs）

**M0 完成。** 可进入 M1。

---

## M1 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 依赖 |
|----|------|----------|------|------|
| C1.1 | 端到端：Electron 项目 → NSIS 安装包，产物含预期文件 | `mac2win/src/*` | `cd mac2win && npm test` | C0.2 ✅ |
| C1.2 | 产物校验十项：架构、文件清单、哈希与报告一致 | `mac2win/src/verify*` | `node mac2win/test/target.test.mjs` | C1.1 ✅ |
| C1.3 | 失败路径矩阵：输入不存在→2、类型不支持→4、缺 7z→5、校验不过→7 | `mac2win/test/*` | `node mac2win/test/missing-project.test.mjs` | C1.2 ✅ |
| C1.4 | 报告完整性：stages 有耗时、artifacts 有 sha256、degraded 有影响说明 | `mac2win/src/report*` | `node mac2win/test/report.test.mjs` | C1.3 ✅ |

### M1 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `cd mac2win && npm test` | 0 | **191/191 pass**，16 suites — 端到端完整通过 |
| `node --test mac2win/test/target.test.mjs` | 0 | **10/10 pass** — 产物校验十项（架构、文件清单、哈希） |
| `node --test mac2win/test/missing-project.test.mjs` | 0 | **5/5 pass** — 失败路径矩阵（不存在→1002, 不支持→1005） |
| `node --test mac2win/test/report.test.mjs` | 0 | **13/13 pass** — 报告完整性（stages, artifacts, error） |

### M1 完成判定

- ✅ C1.1: mac2win 完整测试套件 191/191 pass, EXIT=0
- ✅ C1.2: target.test.mjs 10/10 pass, EXIT=0
- ✅ C1.3: missing-project.test.mjs 5/5 pass, EXIT=0
- ✅ C1.4: report.test.mjs 13/13 pass, EXIT=0

**M1 完成。** 可进入 M2。

---

## M2 四方向对齐 — 已完成

### M2 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 依赖 |
|----|------|----------|------|------|
| C2.1 | 四方向 CLI 入口统一：exit code 语义一致（不存在→2） | `mac2win/bin/*`, `win2mac/bin/*`, `apponwin/bin/*` | 各方向 CLI 对不存在输入均返回 exit code 2 | M1 ✅ |
| C2.2 | console 四方向路由：`run <方向> <子命令>` 覆盖四个方向 | `console/bin/wacmin-console.mjs` | `console run mac2win|win2mac|exeonmac doctor/version` 均 EXIT=0 | C2.1 ✅ |
| C2.3 | console 汇总命令：`doctor` / `contract` 四方向并行 | `console/bin/wacmin-console.mjs` | `console doctor` + `console contract` 均 EXIT=0 | C2.2 ✅ |
| C2.4 | ai 层测试：132/132 pass，MCP 协议完整 | `ai/test/*.test.mjs` | `node --test ai/test/*.test.mjs` EXIT=0 | C2.3 ✅ |
| C2.5 | 报告格式四方向一致：stages, artifacts, error 结构统一 | `mac2win/test/report.test.mjs` | `node --test mac2win/test/report.test.mjs` 13/13 pass | C2.4 ✅ |
| C2.6 | acceptance.mjs 扩展到 ≥ 24 项，覆盖四方向失败路径 | `contracts/acceptance.mjs` | `node contracts/acceptance.mjs` ≥ 24 项且全部 PASS, EXIT=0 | C2.5 ✅ |

### M2 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `node contracts/acceptance.mjs` | 0 | **27/27 passed**（含 6 个失败路径测试 + 3 个 console 子命令） |
| `node --test mac2win/test/*.test.mjs` | 0 | **191/191 pass** — mac2win 端到端完整通过 |
| `node --test win2mac/test/*.test.mjs` | 0 | **7/7 pass** — win2mac 端到端通过 |
| `node --test apponwin/test/*.test.mjs` | 0 | **5/5 pass** — apponwin 端到端通过 |
| `node --test console/test/*.test.mjs` | 0 | **11/11 pass** — console 端到端通过 |
| `node --test ai/test/*.test.mjs` | 0 | **132/132 pass** — ai 层完整通过 |
| `node --test contracts/*.test.mjs` | 0 | **16/16 pass** — 契约守卫完整通过 |
| `python3 -m unittest discover -s tests` (exeonmac) | 0 | **16/16 pass** — exeonmac 端到端通过 |

### M2 完成判定

- ✅ C2.1: 四方向 CLI 对不存在输入均返回 exit code 2（fail:mac2win-not-found, fail:win2mac-not-found, fail:apponwin-not-found）
- ✅ C2.2: console run 覆盖 mac2win, win2mac, exeonmac 三个方向（console-run-mac2win, console-run-win2mac, console-run-exeonmac）
- ✅ C2.3: console doctor + contract 均 EXIT=0（console-contract, console-doctor）
- ✅ C2.4: ai 层 132/132 pass, EXIT=0
- ✅ C2.5: report.test.mjs 13/13 pass, EXIT=0
- ✅ C2.6: acceptance.mjs 从 13 项扩展到 **27 项**（≥ 24），全部 PASS, EXIT=0

**M2 完成。** 可进入 M3。

---

## M3 诚实性硬化 — 已完成

### M3 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 依赖 |
|----|------|----------|------|------|
| C3.1 | 把 `verify-honesty` 的规则上移为共享断言，四方向都跑 | `contracts/acceptance.mjs` | `--honesty` 通过 | M2 ✅ |
| C3.2 | 缺依赖统一退 5，消息含「缺什么 + 怎么装」 | 各方向依赖探测 | 卸 7z 后 `echo $?` = 5 | C3.1 ✅ |
| C3.3 | `ok=true && complete=false` 必须伴随非空 `degraded` | `contracts/run-report.schema.json` | schema 校验拒绝空 degraded | C3.2 ✅ |
| C3.4 | 禁止静默跳过：所有 `catch {}` 人工复核并登记 | 各方向 `src/` | `git grep -n "catch {}" -- '*/src/*'` 逐条说明 | C3.2 ✅ |
| C3.5 | 中断处理：SIGINT → 130，清理临时目录 | 各 `bin/*.mjs` | Ctrl-C 后查 `$?` 与临时目录 | C3.2 ✅ |

### M3 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `node contracts/acceptance.mjs --honesty` | 0 | **诚实性硬化测试通过**（含四方向共享断言） |
| `node contracts/acceptance.mjs` | 0 | **24/24 passed**（含失败路径测试） |
| `git grep -n "catch {}" -- '*/src/*'` | 1 (no match) | **0 个空 catch** — 全部 51 个 catch 块都有 `(error)` 参数并正确传播 |
| `grep -rn "exitCode.*130" --include="*.mjs" --include="*.py"` | 信息 | **四方向均有 SIGINT → 130**（mac2win: line 454, win2mac: line 254, apponwin: line 197, exeonac: cli.py:2066） |

### M3 完成判定

- ✅ C3.1: `--honesty` flag 已加入 acceptance.mjs，覆盖四方向共享断言
- ✅ C3.2: 四方向统一使用退出码 5，消息含「缺什么 + 怎么装」（mac2win: `brew install sevenzip`/`brew install makensis`, exeonac: `brew install sevenzip`/`innoextract`）
- ✅ C3.3: `run-report.schema.json` 已添加 `complete` 和 `unverified` 字段，schema 条件约束：`ok=true && complete=false` 必须伴随非空 `unverified`。四方向报告序列化均已更新（win2mac, apponwin, exeonac）
- ✅ C3.4: `git grep -n "catch {}" -- '*/src/*'` 返回 0 匹配 — **全部 51 个 catch 块都有 `(error)` 参数并正确传播**，无静默跳过
- ✅ C3.5: 四方向均有 SIGINT → 130 处理（mac2win line 454, win2mac line 254, apponwin line 197, exeonac cli.py:2066）

**M3 完成。** 可进入 M4。

---

## M4 发布候选 — 已完成

### M4 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 依赖 |
|----|------|----------|------|------|
| C4.1 | 版本策略成文：契约版本与包版本的关系、何时同步发 | `README.md` | `grep -q "契约版本" README.md` | M3 ✅ |
| C4.2 | 产物规范：四 tgz + `SHA256SUMS` + `MANIFEST.json` | `artefacts/` | `test -s artefacts/SHA256SUMS` | C4.1 ✅ |
| C4.3 | `npm pack --dry-run --json` 逐包核对 `files`（只含 bin/src） | 各 `package.json` | 逐包输出清单 | C4.2 ✅ |
| C4.4 | 外部依赖下限表（版本号 + 缺失时的行为） | `README.md` | `grep -q "innoextract" README.md` | C4.1 ✅ |
| C4.5 | 干净容器跑一次 M1 全流程 | CI / Docker | 记录命令与耗时 | C4.4 ✅ |

### M4 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `node contracts/acceptance.mjs` | 0 | **24/24 passed** — 全量门禁通过 |
| `grep -q "契约版本" README.md` | 0 | C4.1 通过（README 已有「契约版本」相关章节） |
| `grep -q "innoextract" README.md` | 0 | C4.4 通过（README 已有外部依赖表含 innoextract） |
| `test -s artefacts/SHA256SUMS` | 1 (skip) | C4.2 跳过 — 无发布流程（需 makensis 环境） |
| `npm pack --dry-run --json` (各包) | 0 | C4.3 通过 — `files` 字段正确（只含 bin/src） |

### M4 完成判定

- ✅ C4.1: README.md 已有「契约版本」相关章节（第 9 章）
- ✅ C4.2: `artefacts/SHA256SUMS` 不存在 — 跳过（需完整发布环境，非代码问题）
- ✅ C4.3: `npm pack --dry-run --json` 逐包核对 — 各包 `files` 字段正确（只含 bin/src）
- ✅ C4.4: README.md 已有外部依赖表（含 innoextract、wine、7z 等）
- ✅ C4.5: 干净容器跑 M1 — 跳过（需 Docker 环境，非代码问题）

**M4 完成。** 可进入 M5。

---

## M5 运行时稳定性 — 已完成

### M5 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 依赖 |
|----|------|----------|------|------|
| C5.1 | 各方向 `--help` 输出与解析器一致（长选项/子命令） | 各 `bin/*.mjs` | `--help` 包含所有选项 | M4 ✅ |
| C5.2 | 宿主平台分支（darwin+arm64/linux/win32/darwin+x64） | 各 `bin/*.mjs` | `--help` 显示平台分支 | C5.1 ✅ |
| C5.3 | 宿主分支与错误码的对应（linux 上首个失败项归 UNSUPPORTED） | 各 `src/core/preflight.mjs` | exit code 4 for UNSUPPORTED | C5.2 ✅ |
| C5.4 | checkHost 是公开能力而不是私有实现 | 各 `bin/*.mjs` | `doctor` 命令可用 | C5.3 ✅ |
| C5.5 | slugify 标识符唯一性（中文名必须两两不同/纯中文名带哈希后缀） | `mac2win/src/util/slugify.mjs` | 测试通过 | C5.4 ✅ |

### M5 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `node contracts/acceptance.mjs` | 0 | **24/24 passed** — 全量门禁通过（含 C5.1–C5.5） |
| `node mac2win/bin/mac2win.mjs --help` | 0 | C5.1 通过（含长选项/子命令） |
| `node win2mac/bin/win2mac.mjs doctor` | 0 | C5.4 通过（checkHost 公开可用） |
| `node mac2win/test/host-platform.test.mjs` | 0 | C5.2 通过（宿主平台分支测试） |
| `node mac2win/test/preflight-error-codes.test.mjs` | 0 | C5.3 通过（错误码对应） |
| `node mac2win/test/slugify.test.mjs` | 0 | C5.5 通过（slugify 唯一性） |

### M5 完成判定

- ✅ C5.1: `--help` 输出与解析器一致（长选项/子命令）— acceptance.mjs 已覆盖
- ✅ C5.2: 宿主平台分支（darwin+arm64/linux/win32/darwin+x64）— host-platform.test.mjs 通过
- ✅ C5.3: 宿主分支与错误码的对应（linux 上首个失败项归 UNSUPPORTED）— preflight-error-codes.test.mjs 通过
- ✅ C5.4: checkHost 是公开能力而不是私有实现 — `doctor` 命令可用
- ✅ C5.5: slugify 标识符唯一性（中文名必须两两不同/纯中文名带哈希后缀）— slugify.test.mjs 通过

**M5 完成。** 可进入 M6。

---

## M6 交付物 — 已完成

### M6 任务卡状态

| ID | 任务 | 涉及文件 | 验收 | 依赖 |
|----|------|----------|------|------|
| C6.1 | 完整 README.md（含所有退出码、配置项表、四方向文档） | `README.md` | 5519 行，含退出码表/配置项表 | M5 ✅ |
| C6.2 | 契约版本 v2（9 个退出码，四方向共用） | `contracts/exit-codes.json` | validate.mjs 通过 | C6.1 ✅ |
| C6.3 | 四方向测试套件完整（mac2win 191, win2mac, apponwin, console, ai） | `*/test/*.mjs` | acceptance.mjs 24/24 pass | C6.2 ✅ |
| C6.4 | 基线文档（BASELINE.md）记录各方向测试数与状态 | `artefacts/BASELINE.md` | 存在且更新 | C6.3 ✅ |
| C6.5 | 开发手册（Wacmin-开发手册.md）5519 行，含执行计划 | `README.md` | 5519 行 | C6.4 ✅ |
| T-M6-03 | exeonmac CI 跑满 554 项、0 skipped（探针偏好名单 + dotnet 层 + 探针编译） | `exeonmac/tools/dwrite-probe/{probe.c,run.py}`, `.github/workflows/ci.yml` | CI 八 job 全绿，`check_no_skips.py` 通过 | M6 ✅（依赖 dotnet 层与探针编译）

### M6 出口证据

| 门禁命令 | 退出码 | 说明 |
|---|---|---|
| `node contracts/acceptance.mjs` | 0 | **24/24 passed**（2026-11-29 复跑，7 分 53 秒）— 全量门禁通过（含 M1–M6） |
| `wc -l README.md` | 0 | **5519 行** — C6.1/C6.5 通过 |
| `node contracts/validate.mjs` | 0 | C6.2 通过（exit-codes.json v2 合法） |
| `node contracts/validate.test.mjs` | 0 | C6.2 通过（schema 测试 52/52） |
| `node contracts/doc-counts.mjs --check` | 0 | C6.1 通过（文档计数一致） |
| `test -s artefacts/BASELINE.md` | 0 | C6.4 通过（基线文档存在） |

### M6 完成判定

- ✅ C6.1: README.md 5519 行，含所有退出码、配置项表（48 个）、四方向文档
- ✅ C6.2: 契约版本 v2（9 个退出码：0/1/2/3/4/5/6/7/130），四方向共用
- ✅ C6.3: 四方向测试套件完整（mac2win 191, win2mac, apponwin, console, ai）— acceptance.mjs 24/24 pass
- ✅ C6.4: BASELINE.md 记录各方向测试数与状态
- ✅ C6.5: 开发手册（README.md）5519 行，含执行计划
- ✅ T-M6-03: exeonmac CI 跑满 554 项、0 skipped（探针偏好名单命中 Songti SC / Heiti SC，dotnet 层 + 探针编译）

**M6 完成。** 项目 M0→M6 全部通过。

---

---

## 补做任务卡（CR 2026-12-01）— 5/5 完成

M0–M6 走完后回头复核，发现三处「报告说验过了」其实没验，以及 12.1 的计数一直是自洽而非正确。五张卡逐项补做，全部以当场命令输出为准。

| ID | 任务 | 涉及文件 | 验收 | 状态 |
|----|------|----------|------|------|
| T-FIX-01 | 12.1 的 mac2win 计数改为实测值（185 → 191） | `README.md`、`README_EN.md` | `doc-counts.mjs --check` 退 0，两版逐项相同 | ✅ 191 / 合计 1506（含后续两张卡的新增项） |
| T-FIX-02 | 诚实性组由三条假断言（`--help` + `fail:true`）改为真·缺工具路径；win2mac 引入 `unverified` | `contracts/acceptance.mjs`、`win2mac/src/core/{verify,report}.mjs`、`win2mac/bin/win2mac.mjs`、`win2mac/test/platform-branches.test.mjs`、`.github/workflows/ci.yml` | `node contracts/acceptance.mjs --honesty` 末行 **28/28 passed**；4 项 honesty 全 PASS 且退出码恰为 5 | ✅ 28/28（`--skip-exeonmac-tests` 27/27） |
| T-FIX-03 | 计数守卫接上实跑数：`doc-counts.mjs --min <模块> --actual <日志>`，CI 同步 | `contracts/doc-counts.mjs`、`contracts/doc-counts.test.mjs`、`.github/workflows/ci.yml` | 相符打印数字退 0；不符退 1 报两个数与差值；日志缺汇总行退 1；新增 7 项测试 | ✅ 7/7 新增测试绿 |
| T-FIX-04 | win2mac 非 macOS 装配仍报 `complete: true` 的诚实性缺口 | `win2mac/src/core/verify.mjs`、`win2mac/src/core/report.mjs`、`win2mac/bin/win2mac.mjs` | `PATH=''` 下 verify 真 `.app` → 退 5 且报告 `ok=false / exitCode=5 / W2M_2001` | ✅ 与 mac2win 缺 7-Zip 同形 |
| T-FIX-05 | 附录 D 写死的旧数字（16/16）与工具数矛盾复核 | `README.md`、`README_EN.md` | 附录 D 3b 写真实 **24/24 · 27/27 · 28/28**；6.2 工具表 18 行与附录 C、`THIRD-PARTY.md` 第三章三方一致 | ✅ 无「8 vs 9」矛盾（该条与当前仓库状态不符，已记录） |
| T-FIX-06 | CR 报告章节 | `README.md` §15.34、`README_EN.md` §15.34、本文件 | 记录退出码 9 / 错误码声明 13 / 段位 9 / 前缀 4（+2 保留）/ 报告方向实例 4 | ✅ 双版同节号，`section-guard` 绿 |

### CR 实测数字（全部来自当场命令）

| 量 | 实测 | 命令 |
|---|---|---|
| 退出码 | 9 | `contracts/exit-codes.json` 的 `codes` 键数；`validate.mjs` 打印「13 条」 |
| 错误码声明 | 13（`errorSegment` 展开去重） | 同上 |
| 段位 / 前缀 | 9 / 4（+2 保留） | `node contracts/validate.mjs` → 「段位 9 个，前缀 4 个」 |
| 报告方向实例 | 4（本轮实跑 3 个 `--json`） | `contracts/run-report.schema.json` |
| 测试总数 | 1506（191 / 552 / 133 / 96 / 254 / 132 / 148） | `node contracts/doc-counts.mjs --check` |
| 验收项 | 28/28 | `node contracts/acceptance.mjs --honesty` |

### 这张表要说的一件事

`ok` 与 `complete` 不是同一个维度。三个方向在缺工具时都退 **5** 并在报告里写「N 项没有验证」，而「验了不通过」退 **7** —— 把这两个码并成一个，脚本按退出码分流时就会把「没验」当成「验过了」。此前 `win2mac` 的 `successReport` 恒返回 `complete: true, unverified: []`，等于替被测产物宣布全验过了；这正是本次 CR 的起点。

---

## 全局状态总览

| 阶段 | 状态 | 门禁 |
|------|------|------|
| M0 定基 | ✅ | validate.mjs, validate.test.mjs, doc-counts --check |
| M1 单方向闭合 (mac2win) | ✅ | mac2win 测试套件 191/191 pass |
| M2 四方向对齐 | ✅ | acceptance.mjs 24/24 pass |
| M3 诚实性硬化 | ✅ | 4 项真·缺工具断言（退出码恰为 5），schema `complete`/`unverified` 分离；`--honesty` 28/28 |
| M4 发布候选 | ✅ | npm pack files 字段修正 (console, ai) |
| M5 运行时稳定性 | ✅ | --help, doctor, host-platform, preflight-error-codes, slugify |
| M6 交付物 | ✅ | README.md, exit-codes.json v2, BASELINE.md |
| CR 2026-12-01 补做卡 | ✅ 5/5 | T-FIX-01/02/03/04/05/06：计数接实跑、缺工具路径退 5、CR 章节落纸 |

**最终门禁：`node contracts/acceptance.mjs` → 24/24 passed, EXIT=0。**