<!-- canonical-source: packages/app-kit/sdk/state-and-files.md -->
<!-- source-sha256: 6f4489ed00ab26f118719d1137f805bc1947ef0aacd5e34564bf28c83cb1b02f -->

> 英文版为准；本说明仅供人类参考。

# 状态与文件

app 把自己的数据存为 app 状态，把作者的作品存为项目文件。按东西**是什么**来选，不按大小。

## app 状态（能力 `state`）

存档、偏好、缓存：作者从不会当成文件看待的一切。

| 方法 | 参数 → 结果 |
|---|---|
| `state.get` | `{ key }` → `{ value \| null }` |
| `state.set` | `{ key, value }` → `{}`；桌面不能写入时回 `read-only` |
| `state.remove` | `{ key }` → `{}` |
| `state.keys` | `{ prefix? }` → `{ keys }` |
| `state.changed`（事件） | `{ key }`：同一 app 的另一个窗口写了它 |

值须可结构化复制，每个最多 8 MB。键属于 app 自己：桌面会盖上 app 的 id，所以键永远碰不到别的 app 的数据。在桌面之外的 app 自己的页面上，同样的调用存在 `localStorage`。在桌面里，安装进来的 app 没有自己的存储：框是沙箱、来源不透明，`localStorage`、`sessionStorage`、`IndexedDB` 与 cookie 会抛错或不可用。`state.*` 经桥接是 app 数据唯一存放的地方；不要加存储后备。

### 多个窗口，同一份状态

同一 app 的窗口共用状态，而状态没有比较后写入（compare-and-set）。两个窗口在同一瞬间读出一个列表、修改、再整个写回，只会留下其中一个的修改。请**一条记录一个键**（例如 `letter:<box>:<id>`），用 `state.keys` 列出，让每个窗口只写自己的记录。先读后写；不要长期持有一份副本再整个写回。

### 带上旧数据

app 从原本自己存数据的地方（自己的 `localStorage` 或数据库）搬进桌面时，桌面可以在第一次开启时，把那些数据只读地复制一次到 app 的状态键里。对应关系放在桌面；随 app 一起提出，并列出每一个旧键。

## 项目文件（能力 `files`）

会出现在作者项目硬盘上的一切。

| 方法 | 参数 → 结果 |
|---|---|
| `files.pick` | `{ kinds, multiple? }` → `{ items }`；桌面显示自己的选择器 |
| `files.read` | `{ id }` → `{ item }`；只限桌面交给它的 id（选择、启动参数、意图）或 app 自己建立的 |
| `files.create` | `{ name, kind, body \| bytes, folder?, artifactKind? }` → `{ id, hash }` |
| `files.save` | `{ id, body \| bytes, baseHash }` → `{ hash }`；文件在 `baseHash` 之后被改过则回 `conflict` |
| `files.export` | `{ name, mime, body \| bytes }` → `{}`；是下载，不是项目文件 |

项目条目是 `{ id, name, kind, artifactKind, body?, bytes?, format?, hash, updatedAt, projectId }`。桌面强制执行的规则：

- app 只能覆写自己建立的文件，或以编辑意图交给它的文件，绝不能写入写作路线拥有的文档。app 可以**建立**成品，把它移进文稿是作者自己的步骤。
- 每次保存都必须带 `baseHash`。
- 写入遵守桌面的写入租约；只读租约下回 `read-only`。
