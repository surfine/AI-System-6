<!-- canonical-source: tooling/ios-spike/README.md -->
<!-- source-sha256: cb1f74275520250d66674c3330d98abcc026b52f226cce0f2d3ef6d84d99b1df -->

> 英文版为准；本说明仅供人类参考。
# tooling/ios-spike（历史）

P4 iOS spike 的量测与分类脚本（2026-11-27，`internal/evidence/p4-ios-spike/`）。它们驱动 Debug 专用的
`SpikeRunner` 与探针；进程内服务器成为 iOS App 的正式路径时，移植把这些移除了：`-AISystem6InProcess`、
`-AISystem6Baseline`、`-AISystem6Spike` 启动参数已不存在，所以 `run-sim.sh` 和 `run-device.sh` 只能在
spike 自己的提交上重现。

正式工具在 `tooling/ios-routes/`：

- `build-ios-routes.mjs` 打包进程内服务器（由 `tooling/build-ios-web-payload.mjs` 调用）。
- `run-route-cases.mjs` 在 Node 环境跑路由案例；`test-sim.sh` 在 iOS 模拟器上跑这些案例和原生桥的
  XCTest（`xcodebuild test`）。
- `load-each-route-module.mjs` 检查每个路由模块都能在 iOS 页面里加载。
- 启动时间与内存来自 App 自己的统一日志（`LaunchMetrics.swift`，subsystem `me.aaronlau.aisystem6`，
  category `launch`），Release 与 Debug 相同。
