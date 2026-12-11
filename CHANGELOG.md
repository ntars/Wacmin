# 更新日志

本文档记录 Wacmin 的所有重要变更，格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循[语义化版本](https://semver.org/lang/zh-CN/)。

版本唯一真源是根目录 [`VERSION`](./VERSION)；五个 `package.json`（`ai` / `apponwin` / `console` / `mac2win` / `win2mac`）与 `exeonmac/pyproject.toml` 全部同步为同一号。

## [1.0.0] - 2026-12-11

首个正式发布版。

### 这个产品是什么

把「macOS 与 Windows 之间的应用互通」拆成四个方向——两个宿主 × 两类动作——每个方向独立成立，但共用一层对外契约。

它是**互通套件**，不是虚拟机：不提供完整的 Windows 或 macOS 运行环境，只解决「产出安装包」与「运行程序」两类具体动作。任一方向的依赖、测试、发布都不影响其余三个；也不做「必须全装才能用」的整体包。

### 四个方向的发布状态

| 方向 | 做什么 | 状态 |
|---|---|---|
| `mac2win` | 在 Mac 上把项目打成 **Windows 安装包** | 可发布 |
| `exeonmac` | 在 Mac 上**直接运行** Windows 程序 | 可发布 |
| `win2mac` | 在 Windows 上打 **macOS 应用包**（`.app` + zip） | 可发布 |
| `apponwin` | 在 Windows 上**运行** macOS 程序 | 实验性，未取得可复现结论 |

第四个方向不标注「完成」：它依赖的 macOS 运行层在 Windows 上没有可复现的验证结论，写「已支持」就是假的。前三方向的状态由各自的测试与契约检查支撑。

### 首次发布包含的能力

- **安装包产出**：MSI（纯 Python 拼装 CFB 容器）、NSIS（调 `makensis` 编译）、Inno Setup（ISCC 在 wine 下编译后用 `innoextract` 解回来验证）。测试样本一律现场生成，不用预置二进制。
- **macOS 应用包产出**：`.app` 目录结构、`Info.plist` 生成、目录 / 符号链接 / `Contents/MacOS/*` 的权限位规则（`S_IFDIR` / `S_IFLNK` / `0755` 兜底），解压后 `ls -l` 与 `plutil -lint` 均通过。
- **Windows 程序运行层**：Wine 运行时由 `wepack runtime install` 从上游获取（不随本项目分发）；路径别名、版本排序、字体段、层 DLL 索引都有对应测试。
- **自研格式解析**：PE 头、zip 读写（不依赖宿主 Unix 位）、plist、Mach-O、CFB 复合文档、MSI 表、MIME 表、YAML 子集、HTTP 服务与 SSE 推送——**七个模块零第三方 npm / PyPI 依赖**，测试框架用 `node:test` 与 `unittest`。
- **契约先行**：`contracts/` 单点定义退出码、错误码段位、报告 schema；`validate.mjs` 是「契约是否被遵守」的唯一权威，且它自己也有测试与「本模块检查器 vs `validate.mjs` 对同一份报告结论必须一致」的 17 项交叉断言。
- **看板**：`console` 记录历史与产物，指向 `WACMIN_HOME`（默认 `~/.wacmin`），测试与多实例隔离用 `WEXE_HOME`。
- **MCP 接入**：协议层严格按 MCP 2025-06-18 的 stdio 传输实现——换行分隔的 JSON-RPC，`stdout` 只允许出现协议消息，日志一律走 `stderr`。
- **AI 侧**：`ai/` 下的 skills / experts 包，供 MCP 客户端按能力调用。

### 实测（本版发布时现场跑出）

- `node --test contracts/*.test.mjs` → **152 passed / 0 failed / 0 skipped**（28 个 suite）
- 各方向 `npm test` / `python3 -m unittest` 全绿，**0 项跳过**；`tools/check-no-skips.mjs` 守住「不许用 skip 换绿灯」
- 实现阶段 `phase 5`（`wepack version` 可查）

### 已知限制

- 第四个方向（`apponwin`）为实验性；`wepack spike` 需要真实的 Windows + WSL2 + Darling 环境，本机（macOS）未演练。
- Wine 不随本项目分发；`exeonmac` 的端到端用例需要本机已装 Wine，否则只跑不依赖 Wine 的部分。
- 单文档制：全部说明集中在 `README.md` / `README_EN.md`，子目录不保留独立文档。

### 许可

MIT。第三方组件与商标声明集中在 [`THIRD-PARTY.md`](./THIRD-PARTY.md)。
