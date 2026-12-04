<!-- canonical-source: packages/app-kit/sdk/manifest.md -->
<!-- source-sha256: 54997ecc1cd251b43d356b191ba26973846e66dbb31ec4c126b22db81f644fd8 -->

> 英文版为准；本说明仅供人类参考。

# Manifest

`app.manifest.json` 放在桌面托管内容的根目录。桌面在建立任何窗口之前读它，钉版时也检查它。示例见英文版。

## 顶层字段

| 字段 | 含义 |
|---|---|
| `id` | app 的 id：`/apps/` 下的文件夹名，也是仓库名。小写、以连字符分隔 |
| `version` | 语义化版本。发布的 tag 是 `v<version>`，客户端的 `connect({ version })` 也必须一致 |
| `protocol` | 桥接协议，`1` |
| `kit` | 构建时针对的 kit 范围，例如 `">=1 <2"` |
| `windows` | 每个窗口一项（见下） |
| `intents` | app 接受桌面递送的意图（见[能力与方法](capabilities.md)的意图一节） |
| `strings` | `{ en: {...}, zh: {...} }`：桌面代 app 显示的每个键：窗口标题、菜单项、状态文字 |

## 窗口字段

| 字段 | 含义 |
|---|---|
| `window` | 窗口名，在桌面上唯一（camelCase） |
| `app` | 窗口所属的应用；hello 必须报出它 |
| `entry` | 要载入的页面，相对于 app 根目录 |
| `titleKey` | 标题栏用的 `strings` 键 |
| `windowClass`、`paneClass` | 给窗口与窗格的额外 class。桌面总会加上自己的框架 class，见[样式](styling.md) |
| `frameClass`、`statusClass` | 给 iframe 的额外 class；有 `statusClass` 时窗口会有详情栏，显示 app 的状态行 |
| `size` | 首选的 `width` 与 `height`（CSS 长度），桌面仍按屏幕限制 |
| `capabilities` | 窗口可向桥接申请的能力（封闭集合，见下） |
| `services` | 窗口可调用的桌面服务名（见[服务](services.md)） |
| `menus` | 以数据表示的菜单：`{ id, labelKey, items: [{ type: "item", action, labelKey, shortcutId?, conditionId? }, { type: "separator" }] }`。每个 `action` 都以 `menu.command` 送达 app |
| `allow` | 框权限，以 `;` 分隔，限于封闭列表：`fullscreen`、`gamepad`。其他值在钉版时被拒 |
| `status` | 可选的 `{ loading, failed }` 字符串键，用于框载入或失败时的桌面状态行 |

## 能力

`state`、`files`、`receipts`、`intents`、`snapshot`、`model`、`windows`、`appearance`、`access`、`wake`、`services`、`context`、`media`。只列窗口用得到的；其他一律回 `not-permitted`。桌面可能只授予其中一部分（`welcome.capabilities` 会说明）。
