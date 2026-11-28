# Wacmin 基线记录

> 生成时间：2026-11-28
> 仓库根：`/Users/ntars/Documents/Github/Wacmin`
> Node 版本：v26.13.1

## 契约信息

| 项 | 值 |
|---|---|
| `exit-codes.json` version | **2** |
| 契约目录文件数 | **16**（4 个 JSON schema + 5 个守卫脚本 + 5 个守卫测试 + `validate.mjs`） |
| 退出码数量 | **9**（0, 1, 2, 3, 4, 5, 6, 7, 130） |

## 各方向版本与测试数

| 方向 | package.json version | 测试文件数 | 备注 |
|---|---|---|---|
| `mac2win` | 1.0.0 | **19** 个 `.test.mjs` | Node，需 `makensis` + `7z` |
| `exeonmac` | 1.0.0 (pyproject.toml) | **16** 个 `.py` | Python，需 `wine` + `wepack` |
| `win2mac` | 0.2.0 | **7** 个 `.test.mjs` | Node，无外部依赖 |
| `apponwin` | 0.2.0 | **5** 个 `.test.mjs` | Node，需 WSL2 + Darling |
| `console` | 0.2.0 | **11** 个 `.test.mjs` | Node，汇总四方向 |
| `ai` | 1.0.0 | **4** 个 `.test.mjs` | Node，MCP/技能 |

## acceptance.mjs 当前状态

- 总项数：**13**
- 通过：**8/13**
- 失败项：`console-doctor`, `exeonmac-deps`, `tests:mac2win`, `tests:contracts`（已修复）, `viewport-check`
- 阻塞原因：环境缺 `makensis`（exit 5），非代码问题

## 守卫测试汇总

| 脚本 | 测试数 | 状态 |
|---|---|---|
| `validate.test.mjs` | 52 | ✅ 全绿 |
| `appendix-guard.test.mjs` | 32 | ✅ 全绿（已修复 CASES[0] 与 line 337） |
| `doc-counts.test.mjs` | — | 由 `doc-counts --check` 覆盖 |
| `table-guard.test.mjs` | — | 由 `table-guard.mjs` 覆盖 |
| `section-guard.test.mjs` | — | 由 `section-guard.mjs` 覆盖 |

## 环境依赖状态

| 工具 | 是否在 PATH | 用途 |
|---|---|---|
| `makensis` | ❌ 不在 PATH | NSIS 打包（mac2win / exeonmac-deps） |
| `7z` | ✅ 有（BlueStacks 路径） | 解包 |
| `wine64` | ✅ 有 | Windows 运行时（exeonmac） |
| `innoextract` | ✅ 有 | Inno 解包 |

---

**下次更新**：M1 阶段，mac2win 完整测试通过后。
