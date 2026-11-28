<!-- canonical-source: packages/app-kit/sdk/getting-started.md -->
<!-- source-sha256: a3bcded0a4701a1136a050adbea4c61d65d0c6d27464b8b4795d7a8e3daf1f6f -->

> 英文版为准；本说明仅供人类参考。

# 入门

## app 仓库的结构

新 app 用 TypeScript、Preact 与 Vite，与 CMF Studio（`surfine/cmf-studio`）相同。仓库放源码；构建写出 `dist/`，正是桌面在 `/apps/<id>/` 下托管的内容。

```
my-app/
  index.html              页面；先载入 ais6-bridge.js 再载入 app
  public/
    app.manifest.json     窗口、菜单、字符串、能力（见 manifest.md）
    ais6-bridge.js        桥接客户端，从 kit 复制
    kit.css               kit 样式表，从 kit 复制
  src/
    bridge/               有类型的连接（connect、state、services）
    strings/              英文与简体中文
    main.tsx              先启动桥接，再渲染
  tests/                  单元测试（Vitest）
  package.json            build、test、check
  README.md、README.zh-CN.md、LICENSE、LICENSES.md
```

不需构建的纯 JavaScript app 也能运行，较早的八个 app 就是这样写的；它们的 `tools/build.mjs` 把桌面要托管的文件复制进 `dist/`。

## 快速开始

```bash
npx ais6-app create my-app --name "My App" --name-zh 我的应用
cd my-app && npm install
npm run dev      # 在独立页面上运行
npm run check    # 类型、lint、测试、构建，最后跑 ais6-app check
```

模板就是上面的结构，填好了你的 app id、窗口名和标题：一张通过 `state.*` 自动保存的便条，带「导出」和「清空」的「文件」菜单，`files.export`，语言与生命周期处理，以及给 Dock 用的快照。什么都不改，它就能通过 `ais6-app check`。

## 第一次运行（手动）

1. 把 kit 的 `ais6-bridge.js` 与 `kit.css` 复制到 `public/`。
2. 写一个只有一个窗口的 `public/app.manifest.json`（见 [Manifest](manifest.md)）。
3. 在页面里，先连接再渲染：

```ts
const client = await window.AIS6Bridge.connect({
  appId: "myApp",          // manifest 里窗口所属的 app
  window: "myApp",         // manifest 里的窗口名
  version: "1.0.0",        // 必须等于 manifest 的版本
});
client.ready();            // 首次绘制完成
```

4. 在页面自己的页面（开发服务器或网站）上打开时，`connect` 会得到一个**独立**客户端：状态存在 `localStorage`，文件变成下载，外观跟随 `prefers-color-scheme`，桌面服务回 `unavailable`。设计时要照顾这种情况：app 必须清楚说出自己单独运行时做不到什么。
5. 在桌面里，同一份代码会通过 `MessagePort` 得到托管客户端。作者经「取得更多」安装的 app 跑在沙箱里，来源不透明：没有存储、cookie、父页面或桌面的 `/api`，所以 `state.*`（经桥接）是 app 数据唯一存放的地方；它自己的文件以 CORS 载入。同一个页面在本机桌面直接以 `/apps/<id>/` 打开时同样是沙箱，独立客户端也没有存储。

## app 拥有什么，桌面拥有什么

| app | 桌面 |
|---|---|
| 框内自己的画面 | 窗口、标题栏、菜单与状态行 |
| 自己的状态键（`state.*`） | 作者的项目与文件 |
| 自己的两种语言字符串 | 正在使用的语言与外观 |
| 如何使用服务的回答 | 模型、供应商设置、密钥、服务器路由 |
