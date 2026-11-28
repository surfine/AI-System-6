<!-- canonical-source: packages/app-kit/sdk/services.md -->
<!-- source-sha256: 21a28d4c1bd6e0b2da2d2828e46b64f842de414e3fa4a4abc81335420f7f930b -->

> 英文版为准；本说明仅供人类参考。

# 服务与上下文

## 为什么要有服务

作者在桌面的 Control Panel 里设置模型：带密钥的云端供应商，或本机模型服务器。app 绝不能看到其中任何一项。所以 app 向桌面请求一个**具名服务**，桌面用自己的设置执行调用，再以纯数据回答。

## 调用服务

窗口在 manifest 里列出可调用的名称：`"capabilities": ["services"]` 与 `"services": ["desk.modelLabel"]`。

| 方法 | 参数 → 结果 |
|---|---|
| `service.request` | `{ name, params, requestId? }` → 服务的纯数据结果 |
| `service.cancel` | `{ requestId }` → `{ cancelled }` |

- 名称不在窗口列表上、或窗口没有 `services` 能力，回 `not-permitted`；桌面没有对应适配器，回 `unavailable`。
- 失败以 `{ ok: false, reason }` 回传，原因很短；任何回复与原因都绝不带出密钥、凭证 id、base URL 或端点。
- 可能需要中途停止的调用，给它一个短的 `requestId`；`service.cancel` 会中止桌面为它发起的每个请求与模型任务，回复变成 `{ ok: false, reason: "cancelled" }`。关闭窗口会取消它留下的一切。
- 请求默认等 15 秒。会跑模型的服务可能要一分钟以上（小型本机模型生成六条配文约 26 秒），所以把更长的等待时间作为第三个参数传入：`client.call("service.request", { name, params }, { timeout: 240000 })`。Bureaucracy Meme 和 Endfield Terminal 的模型服务都等 240 秒。
- 在 app 自己的页面上，所有服务都回 `unavailable`。

## 桌面目前提供的服务

| 名称 | 参数 → 结果 |
|---|---|
| `desk.modelLabel` | `{}` → `{ model }`：桌面当前模型的显示名称，没有则为 `""`。用于请求前显示「正在调用某某模型」 |
| `bureaucracyMeme.captions` | Bureaucracy Meme 的字幕草拟 |
| `cmf.capabilities`、`cmf.exportUsdz` | CMF Studio 的导出服务 |
| `endfield.search`、`endfield.ask`、`endfield.answer` | Endfield Terminal 的档案搜索与回答 |

app 专用的服务随需要它的 app 一起加进桌面。当 app 的行为取决于它看不到的设置（云端或本机、哪个模型就绪），由服务承担整个判断，app 只调用一次。

## 模型调用

`model.request` 与 `model.cancel` 在协议 1 中为通用模型调用而保留，目前回 `unavailable`。请使用具名服务。

## 把上下文发布给其他窗口

app 可以把一个小值交给桌面，供桌面自己的窗口读取，例如作者刚查到的内容，让桌面的助手据此回答。

| 方法 | 参数 → 结果 |
|---|---|
| `context.publish` | `{ kind, value }` → `{ ok: true }` |

值必须是纯数据，最多 256 KB；桌面按窗口保存最新的一份，窗口关闭时丢弃。种类是封闭列表（目前只有 `endfield`：`{ query, answer, results }`），其他种类回 `invalid`。
