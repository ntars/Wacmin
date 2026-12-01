# TODO — 待决清单（给人看）

格式固定三列。模型不往这里写「已完成」；完成证据只进 `PROGRESS.md` 的「证据」段。

| [ ] 事项 | 阻塞原因 | 谁来决 |
|---|---|---|
| [ ] M5 正式发布：干净环境整链（新容器 Linux + 一台 Windows 主机）按 README 跑通并计时 | 本机为 macOS 单机，Windows 侧（AppOnWin / Win2Mac 双击）无法在 macOS 上自证；按手册 0A.4 第 7 条不得用 mock 顶替 | 你（需要提供 Windows 环境或 CI runner） |
| [ ] `ACCEPTANCE.sha256` 台账封存：`node tools/acceptance-ledger.mjs --seal` | 手册 0A.6 明写封存需人工确认；且该脚本尚未创建（当前只能用 `git diff` 人工审） | 你（确认后我实现脚本并跑 --seal） |
| [ ] 提交与推送本轮改动（11 个已跟踪文件 + 新增 artefacts/6 个 tgz、TODO.md、issue 模板） | `git commit` / `push` 属于对外可见动作，按约定等你发话 | 你 |
| [ ] 报障渠道是否就用 GitHub Issues（模板已建） | 若你要用邮件列表或 Discussions，模板需另配 | 你 |
