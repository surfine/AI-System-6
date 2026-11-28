<!-- canonical-source: packages/app-kit/sdk/README.md -->
<!-- source-sha256: ed46d0820139bfc199076e871218593ea6f164159d7b27229b1562711c33f0c3 -->

> 英文版为准；本说明仅供人类参考。

# AI System 6 App SDK

AI System 6 的 app 是一个跑在桌面窗口里的网页。桌面给它窗口、菜单栏、作者正在用的外观与语言，并借给它几项服务；app 只通过一个小客户端 `ais6-bridge.js` 与桌面往来，别无他途。同一个页面也能单独运行，用于开发，也给直接打开它的人用。

作者经「取得更多」安装的 app 跑在**沙箱**框里，来源不透明（opaque origin）。它读不到桌面的页面、全局变量、存储、cookie 或 `/api`；桥接是唯一的门，它自己的文件则以 CORS 供给它。十一个内建 app 在仓库里钉版并审过，保留同源框；不要拿它们当新 app 的范本。

已有十个 app 这样运行，并各自发布为独立仓库：DOOM、Micropolis、OpenTTD、One More、明文、潮汐信笺、Bonsai City（含 Rootline 与 Joyride）、Bureaucracy Meme、Endfield Terminal、CMF Studio。新 app 以 CMF Studio（`surfine/cmf-studio`）为范本：TypeScript、Preact 与 Vite。

## 页面

| 页面 | 内容 |
|---|---|
| [入门](getting-started.md) | app 仓库的结构与第一次运行 |
| [Manifest](manifest.md) | `app.manifest.json`：窗口、菜单、字符串、能力、服务 |
| [桥接](bridge.md) | 页面如何连接、消息信封、错误、生命周期 |
| [能力与方法](capabilities.md) | app 可调用的每个方法，按能力分组 |
| [服务与上下文](services.md) | 经桌面调用模型与服务器路由；把上下文发布给其他窗口 |
| [状态与文件](state-and-files.md) | app 状态、并发、项目文件、导入旧数据 |
| [外观与样式](styling.md) | kit 样式表、外观、窗口框、快照 |
| [发布与检查](publishing.md) | 仓库文件、扫描、干净构建、tag 与钉版 |

## 不变的规则

- **桥接是唯一的门。** app 从不读写桌面的全局变量、存储或 DOM，桌面也从不伸手进 app 的页面。安装进来的 app 由浏览器强制：框是沙箱、来源不透明，存储、cookie、父页面与桌面的 `/api` 一律拒绝。
- **app 永远看不到模型设置。** 供应商、密钥、凭证、base URL 与端点都留在桌面；app 只请求具名服务。
- **没有作者参与，什么都进不了作者的项目。** app 只能经 `files.*` 与剪到文件软盘的意图、在作者操作时创建文件，且从不写入写作路线拥有的文档。
- **每项能力都要声明。** manifest 没列出的能力，其方法一律回 `not-permitted`。

## 给 agent

每页都是纯 Markdown。网站上每页同时提供 `.md` 版本，`/sdk/llms.txt` 是索引，`/sdk/llms-full.txt` 收录全部内容。

做 app 的 agent 可以安装技能 `create-ais6-app`（`/sdk/SKILL.md`，或 `npx ais6-app skill`）：新建、构建、检查 app，只在被要求时发布。Claude Code 存为 `.claude/skills/create-ais6-app/SKILL.md`，Codex 存为 `.agents/skills/create-ais6-app/SKILL.md`。
