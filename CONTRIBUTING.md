# 贡献指南

> 本文件说明如何参与 Wacmin 的贡献，适用于外部贡献者与首次参与者。

## 参与方式

| 方式 | 适用场景 | 入口 |
| --- | --- | --- |
| 议题讨论 | 功能建议、设计取舍 | <https://github.com/ntars/Wacmin/issues> |
| 文档改进 | 错别字、示例补充、口径校正 | 直接提交 PR |
| 代码贡献 | 缺陷修复、功能实现 | 见下方流程 |
| 问题反馈 | 使用受阻、异常复现 | <https://github.com/ntars/Wacmin/issues/new> |

发现问题时先在 Issues 里检索，避免重复。**本项目按「文档与代码不允许各说一套」维护**：若 README 的数字与实测不符，属于缺陷，可直接提 Issue 并附复现命令。

## 开发环境搭建

前提：Node.js 20+、Python 3.11+、Rust 1.80+

```bash
# 克隆仓库
git clone https://github.com/ntars/Wacmin.git
cd Wacmin

# 安装依赖
npm install

# 本地运行
node mac2win/bin/mac2win.js --help
```

预期结果：终端输出 mac2win 帮助与可用参数

## 分支模型

- 从 `main` 切出个人分支，命名格式 `feat/简短描述`、`fix/简短描述`、`docs/简短描述`。
- 每个 PR 只处理一件事，变更范围过大时请拆分。
- 禁止直接向 `main` 提交，须通过 PR 合并。

## 提交规范

提交信息遵循 Conventional Commits，格式为 `type(scope): subject`。常用类型：`feat`、`fix`、`docs`、`refactor`、`test`、`chore`。示例：

```text
feat(cli): add config file support
```

subject 用祈使句，一行说清做了什么；需要解释原因时空一行再写正文。

## PR 要求

提交 PR 前请完成以下自查：

- [ ] 变更范围单一，且有对应议题或说明。
- [ ] 提交信息符合上述格式。
- [ ] 本地执行 `npm test` 全部通过。
- [ ] 文档随代码同步更新；README 中的数字已用仓库内脚本或命令复算过。
- [ ] 未引入密钥、私钥、令牌或任何个人数据。
- [ ] 新增第三方依赖时同步更新 `NOTICE`，并确认许可证与本仓库兼容。
- [ ] 描述中说明变更内容、原因与验证方式。

## 测试要求

| 检查项 | 命令 | 通过标准 |
| --- | --- | --- |
| 单元测试 | `npm test` | 全部通过，无跳过用例 |
| 静态检查 | `node --check mac2win/bin/mac2win.js` | 无错误 |
| 构建验证 | `# 无统一构建步骤，各方向独立打包` | 构建成功 |

本仓库**不设覆盖率门槛**：门槛会诱导为凑数字写无断言的用例。要求的是新增行为有对应断言，且断言能失败——只写不断言结果的用例不算测试。

## 验收命令台账

`contracts/` 下的守卫脚本（`validate.mjs`、`doc-counts.mjs`、三个 guard、`acceptance.mjs` 及其测试、契约 JSON）和两侧的 verify 测试，是「判据本身」，不是被测代码。它们的哈希记在 [`ACCEPTANCE.sha256`](./ACCEPTANCE.sha256) 里，防止「测试红了就改断言」。

改了这些文件，必须在 [`ACCEPTANCE.log`](./ACCEPTANCE.log) 追加一行理由，再提交：

```
2026-12-01T07:50:00Z contracts/doc-counts.test.mjs 新增 --actual 用例，断言数 24→31
```

```bash
node tools/acceptance-ledger.mjs --verify   # 全 OK 退 0；未登记的改动/删除/新增退 1 并点名
node tools/acceptance-ledger.mjs --seal --confirm   # 重新封存（需人工确认，等价于宣布新基准）
```

台账只覆盖判据文件，不覆盖产品代码——产品代码本来就该被改。`--seal` 必须带 `--confirm`：误封等于把某次改坏的断言固化成基线。

## 行为准则

参与本项目即表示同意遵守 [行为准则](./CODE_OF_CONDUCT.md)。

## Issue 规范

- 提问前先检索已有议题，避免重复。
- 缺陷报告须包含：环境信息（操作系统、运行时版本）、复现步骤、预期结果、实际结果、完整错误输出。
- **缺陷报告必须带三样：命令原文、退出码、日志**。缺退出码无法归因——本项目的退出码不是「成功/失败」二值，而是 9 个可判定的值（`0/1/2/3/4/5/6/7/130`，见 README 附录 A）。直接套用 [缺陷报告模板](https://github.com/ntars/Wacmin/issues/new?template=bug_report.yml) 可保证三样齐全。
- 若输出里出现 `未验证` / `unverified`，说明那次运行有项目没被真正检查（退出码通常为 5）；请把那几行连同命令一起贴出，不要只报「校验没通过」。
- 功能建议须说明使用场景，以及在**不实现**的情况下现有能力如何替代。
- 涉及具体设备或平台的问题，请写明型号与版本；「在我这里不行」无法定位。

## 许可证声明

贡献内容默认遵循本项目许可证 Apache-2.0 与 MIT 双许可（Apache-2.0 OR MIT），全文见 [LICENSE](./LICENSE) 与分层路由 [LICENSING.md](./LICENSING.md)。提交即表示你有权以该许可证授权你的贡献。

## 相关文件

- 安全漏洞上报渠道：[`SECURITY.md`](./SECURITY.md)
- 第三方依赖与版权边界：[`NOTICE`](./NOTICE)
- 许可分层与逐路径路由：[`LICENSING.md`](./LICENSING.md)
- 项目定位与实测数据：[`README.md`](./README.md)、[`README_EN.md`](./README_EN.md)
