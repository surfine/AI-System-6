<!-- canonical-source: packages/app-kit/sdk/styling.md -->
<!-- source-sha256: 99bbe403cae6dafead4037e4f889f5943ed59ba5da147ece16399416d1b1e136 -->

> 英文版为准；本说明仅供人类参考。

# 外观与样式

桌面有十二种外观，从 System 6 的单色 Classic 到 Liquid Glass，各有浅色与深色。app 应该在每一种里都看起来属于那里，而不需要知道自己身在哪一种。

## kit 样式表

在自己的样式之前载入 `kit.css`（从 kit 复制进 app）。它**只用 token**：约一百个 `--kit-*` 自定义属性（墨色、纸色、窗口背景、字体、控件尺寸、焦点框、按钮颜色等），以及几个使用它们的组件 class：`.kit-pane`、`.kit-button`、`.kit-link-button`、`.kit-field`、`.kit-select-wrap`、`.kit-list`、`.kit-list-row`、`.kit-tabs`、`.kit-tab`、`.kit-scroll`、`.kit-sheet`、`.kit-hint`、`.kit-status-bar`。

在桌面里，客户端会在连接时与每次 `appearance.changed` 时，把桌面解析好的 token 值写到页面根元素上；`kit.css` 里的后备值就是页面单独运行时的样子。自己的部分也用同样的 token 来写（`color: var(--kit-ink)`），绝不要用外观选择器。安装进来的沙箱 app 也会按 URL 载入桌面的 kit 样式表与年代字体；桌面以不透明来源需要的 CORS 头送出这些，以及 app 自己的文件。

客户端还会在 `<html>` 上设置：`data-appearance`（外观 id，仅供图片真的必须换的少数情况）、`data-color-mode`（`light` 或 `dark`）、`data-touch`（触屏时为 `true`，点击目标请维持 `--kit-hit-target`）、`data-reduced-motion`（为 `true` 时，不做非必要的动画）。

`welcome.appearance.oneBit` 在单色外观（Classic）中为 true：app 做得到的话，请不用灰阶与彩色来画。

## 窗口框归桌面

标题栏、菜单栏、警示框、文件选择器与窗口详情栏都由桌面绘制，不在你的页面里。桌面会给每个 app 窗口加上 `extracted-app-window`、`extracted-app-pane`、`extracted-app-frame`，有 `statusClass` 时再加 `extracted-app-status`，并让框填满窗格。manifest 的 `windowClass` 与 `paneClass` 会加在它们旁边；不需要照抄别的 app 的 class 名。

## 造访外观

预览外观的 app（如 Theme Lab）可以请桌面暂时显示某一种：`appearance.visit { theme }` → `{ theme }`；以 `appearance.visit { theme: null }` 结束造访。

## 快照

窗口预览与最小化效果会显示每个窗口的画面。桌面看不到框内，所以由 app 交出一张：`client.enableSnapshots({ producer: "canvas", target })`。`"canvas"` 合成 `target` 底下的 canvas（成本低，适合游戏与绘图）；`"dom"`（默认）把 DOM 栅格化，较慢，不要用在每帧都变的页面。客户端在首次绘制后、暂停时，以及可见变化后最多每秒一次送出画面，并回应桌面的 `window.snapshotRequest`。画面从不离开页面，窗口关闭时丢弃。沙箱不改变这件事：桌面看不到框内，但 app 自己的图片以 CORS 送出，画面仍然可以包含它们。
