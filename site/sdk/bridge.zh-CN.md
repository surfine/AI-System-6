<!-- canonical-source: packages/app-kit/sdk/bridge.md -->
<!-- source-sha256: c185c21f7910b1ebec3894c4d0b02a31f1b1d5c68dce0a45fa5aeec402846f21 -->

> 英文版为准；本说明仅供人类参考。

# 桥接

两边各一份实现：桌面的主机，以及每个 app 都附带的客户端 `ais6-bridge.js`。没有 app 自己手写 `postMessage`。

## 连接

`AIS6Bridge.connect({ appId, window, version, timeout?, applyAppearance? })`：`timeout` 是等待桌面的毫秒数（默认 10 秒）；`applyAppearance` 默认为 true，由 kit 套用桌面的 token。

1. 桌面以 `src="/apps/<id>/<entry>?v=<version>&lang=<en|zh>"` 建立 iframe。
2. 客户端向父页面发出 `{ ais6: "hello", protocol: 1, appId, window }`。内建的框同源；安装进来的 app 的框是沙箱，来源不透明（`"null"`）。
3. 桌面只接受来自它所建立的框（看来消息的 source 窗口，不看来源字符串）、且 `appId` 与 `window` 相符的 hello，回以 `welcome` 和一个 `MessagePort`，之后所有消息都走这个端口。
4. 10 秒内没有 hello，窗口标为失败；之后再成功也不会覆盖。
5. 没有父页面（`window.parent === window`）时，`connect` 改为得到**独立**客户端（见[入门](getting-started.md)）。

`version` 与桌面钉版的版本不同时，页面会重新载入一次；仍不同就报 `version-mismatch` 并拒绝。一个框只有一条连接：同一个框的第二次 hello（例如重新载入）得到新端口，旧端口先关闭。

## 安装进来的 app 跑在沙箱里

内建 app 在仓库里钉版、审过，跑在桌面自己的来源里。作者经「取得更多」安装的 app 不是：它的框带 `sandbox="allow-scripts allow-downloads allow-forms"`，没有 `allow-same-origin`，来源是不透明的。这是桌面的保护，不是可以绕过的东西：

- 除了发出 hello，碰不到 `window.parent`／`window.top`：桌面的 DOM 与全局变量读不到，桌面也不能被导航。
- 没有 `localStorage`、`sessionStorage`、`IndexedDB` 或 `document.cookie`：浏览器直接抛错，桌面的数据库碰不到。
- 没有 `fetch("/api/…")`：桌面 `/api` 会拒绝来自这个框的跨站请求，安装与移除也包括在内。
- 桌面给出或收下的一切，都走桥接。

例外是它自己的文件：静态服务器以 `Access-Control-Allow-Origin: *` 送出，所以脚本、样式、图片、字体，以及对自家资源的 `fetch()`，在不透明来源里都照常载入。hello 与 `MessagePort` 和以前一样，`connect()` 不用改。

在本机桌面直接打开 `/apps/<id>/` 也一样：响应带 `sandbox` 策略，页面同样没有存储。

## 客户端

| 成员 | 作用 |
|---|---|
| `client.welcome` | welcome 对象（见下） |
| `client.standalone` | 在 app 自己的页面上为 `true` |
| `client.call(method, params)` | 发出请求；成功得到结果，失败抛出 `BridgeError`（`code`、`message`） |
| `client.on(event, fn)` | 监听桌面事件 |
| `client.handle(method, fn)` | 回应桌面请求（`menu.command`、`lifecycle.*`、`intent.deliver`、`window.snapshotRequest`） |
| `client.ready()` | 首次绘制完成 |
| `client.status({ text?, key?, host? })` | 这个窗口在桌面上的状态行 |
| `client.menuState({ available, checked, reasons? })` | 哪些菜单动作可用或打勾；桌面缓存它，从不同步询问 |
| `client.setTitle(title)` | 窗口标题 |
| `client.enableSnapshots(config)`、`client.snapshotNow()` | 给窗口预览与最小化用的画面（见[样式](styling.md)） |
| `client.close()` | 断开连接 |

## Welcome

内容包括：`protocol`、`appId`、`window`、`version`；`language`（`en` 或 `zh`）；`appearance`（`id`、`colorMode`、`oneBit`、`touch`、`reducedMotion`、`tokens`、`kitUrl`）；`capabilities`（manifest 列表中被授予的部分）；`readOnly`（桌面此刻能否写入）；`profile`（`desktop` 或 `writing`）与 `phone`；`launch`（开启者交给它的内容，或 `null`）。

## 信封与错误

请求、成功回应、失败回应与事件的格式见英文版代码块。错误码是封闭集合：`unknown-method`、`not-permitted`、`read-only`、`not-found`、`conflict`、`invalid`、`timeout`、`cancelled`、`unavailable`、`internal`。除非方法另有说明，请求 15 秒超时。未知字段会被忽略。二进制数据以转移的 `ArrayBuffer` 传送。

## 生命周期与桌面事件

| 方向 | 方法 | 种类 | 含义 |
|---|---|---|---|
| app → 桌面 | `app.ready` | 事件 | 首次绘制完成 |
| app → 桌面 | `app.status` | 事件 | 状态行文字 |
| app → 桌面 | `menu.state` | 事件 | 可用与打勾的菜单动作 |
| app → 桌面 | `window.setTitle`、`window.activate` | 事件 | 标题；在框内按下指针会把窗口提到前面 |
| app → 桌面 | `input.shortcut` | 事件 | app 没用掉的修饰键组合，让 ⌘W 与菜单快捷键照常运作（客户端自动转发） |
| 桌面 → app | `menu.command` | 请求 | `{ action, arg? }` → `{ handled }` |
| 桌面 → app | `language.changed`、`appearance.changed`、`lease.changed` | 事件 | 新语言、完整外观对象、`{ readOnly }` |
| 桌面 → app | `launch.changed` | 事件 | 已开启窗口收到的 `{ launch }` |
| 桌面 → app | `lifecycle.suspend`、`resume`、`dispose` | 请求 | 保存该保存的；桌面最多等 3 秒 |
| 桌面 → app | `state.changed` | 事件 | 同一 app 的另一个窗口写了 `{ key }` |

`lifecycle.suspend` 带有 `{ cause: "close" | "away" }`。只有 `close` 时，app 可以在状态行说明原因后回 `{ keepOpen: true }`（例如一座存档失败的城市），桌面便让窗口保持开启。回复迟到或没有回复，都不会让窗口留着。
