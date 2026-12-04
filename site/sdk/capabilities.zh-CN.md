<!-- canonical-source: packages/app-kit/sdk/capabilities.md -->
<!-- source-sha256: c82a3682b0348849b832e79412bd49c29d1c44b8770e035731df63a03e2a02d1 -->

> 英文版为准；本说明仅供人类参考。

# 能力与方法

窗口只能调用 manifest 列出的能力所对应的方法，否则回 `not-permitted`；未知方法回 `unknown-method`。

安装进来的 app 跑在沙箱里，来源不透明：它没有自己的存储、cookie、父页面，也没有桌面的 `/api`。下面每个方法都是通往桌面的路；没有第二道门。

| 能力 | 方法与事件 | 页面 |
|---|---|---|
| `state` | `state.get`、`state.set`、`state.remove`、`state.keys`；事件 `state.changed` | [状态与文件](state-and-files.md) |
| `files` | `files.pick`、`files.read`、`files.create`、`files.save`、`files.export` | [状态与文件](state-and-files.md) |
| `intents` | `intent.dispatch`、`intent.available`；桌面发来的请求 `intent.deliver` | 见下 |
| `receipts` | `receipts.begin`、`.update`、`.finish`、`.recordModelAnswer`、`.recordUserAction` | 见下 |
| `windows` | `window.open` | 见下 |
| `appearance` | `appearance.visit`；事件 `appearance.changed`、`language.changed` | [样式](styling.md) |
| `snapshot` | 事件 `window.snapshot`；请求 `window.snapshotRequest` | [样式](styling.md) |
| `services` | `service.request`、`service.cancel` | [服务](services.md) |
| `context` | `context.publish` | [服务](services.md) |
| `access` | `access.session`、`access.verify` | 见下 |
| `wake` | 无方法：窗口在前景时桌面保持屏幕常亮 | 见下 |
| `model` | `model.request`、`model.cancel`（保留，目前回 `unavailable`） | [服务](services.md) |
| `media` | `media.snapshot`、`media.beat`、`media.command`；事件 `media.changed` | 见下 |

## 窗口

`window.open { window, launch? } → { opened: true }` 开启**同一个 app** 的另一个窗口（其他窗口回 `not-permitted`）。`launch` 必须是纯 JSON 数据（可含字节），最多 8 MB；其中的 `items` 与 `intent` 会被丢弃，因为它们会授予项目文件的访问权。被开启的窗口在 `welcome.launch` 收到它；若已开启，则以 `launch.changed` 收到。

## 意图

- **递送给 app**：manifest 的 `intents` 每一项，桌面都会开窗、等 `app.ready`，再发 `intent.deliver { intent, items, receiptId, options }`；app 回 `{ ok, reason?, publicErrorReason?, outputObjectIds?, affectedObjectIds?, destination? }`，桌面在外围记录运行回执。
- **由 app 发出**：`intent.dispatch { intent, itemIds, appId?, options? }` → `{ ok, reason, appId, receiptId }`；`intent.available { intent, itemId, appId? }` 说明意图会不会被接受。
- **剪到文件软盘**：`intent.dispatch { intent: "clip", appId: "fileFloppy", items }`，每项 `{ kind: "image" | "text", name, type, blob, alt?, meta? }`，最多 4 项、8 MB。图片成为当前项目的附件，文字成为文件软盘卡片；没有当前项目时回 `{ ok: false, reason: "no-project" }`。这是 app 把东西放进作者项目的唯一途径，且只在作者亲手操作时。

## 回执

为作者执行工作的 app 可以记录它。桌面会盖上项目与 app 的印记，app 从不自己指名，也只能碰自己开始的回执；框消失时，未完成的回执标为 `interrupted`。各方法参数见英文版表格。回执只记可核实的事实，绝不含密钥、供应商机密或推理过程。

## 访问

在公开的网页版桌面上，有些服务器路由需要已验证的会话。`access.session` → `{ profile, verified }` 说明桌面运行在哪里（`local`、`public` 等）以及访客是否已验证；`access.verify` → `{ verified }` 请桌面执行它的检查。安装进来的 app 不能直接调用桌面的 `/api`（沙箱框的请求会被当作跨站拒绝）；用它们知道自己在哪里，需要桌面做事时用能力或服务。

## 常亮

列出 `wake` 的窗口在作者面前时保持屏幕常亮（游戏、阅读器）。由桌面持有与释放，app 不需调用任何方法。

## 媒体

桌面只有一个音乐播放器，就是 Soundscape 的。`<audio>` 元素由桌面持有，所以窗口关掉后音乐会继续播放。列出 `media` 的窗口操作这个播放器，自己不播放任何东西。

- `media.snapshot → { playing, title, artist, position, duration, volume, muted, shuffle, repeat, queue, saved, … }` 是目前的状态。
- `media.beat → { playing, energy, bass, mid, high, beat, bpm, color }` 是节拍分析，用来画画面。每一帧最多问一次。
- `media.command { action, … } → { ok, snapshot }` 送出指令，例如 `toggle-play`、`next`、`seek { position }`、`set-volume { level }`。
- 播放有变化时，事件 `media.changed` 会带来新的状态。
