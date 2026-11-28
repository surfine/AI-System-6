# tooling/ios-spike (historical)

The P4 iOS spike's measurement and classification scripts (2026-11-27,
`internal/evidence/p4-ios-spike/`). They drove the Debug-only `SpikeRunner` and its probes,
which the port removed when the in-process server became the iOS app's formal path: the
`-AISystem6InProcess`, `-AISystem6Baseline` and `-AISystem6Spike` launch flags no longer exist,
so `run-sim.sh` and `run-device.sh` reproduce the spike only on the spike's own commit.

The formal tools live in `tooling/ios-routes/`:

- `build-ios-routes.mjs` bundles the in-process server (run by `tooling/build-ios-web-payload.mjs`).
- `run-route-cases.mjs` runs the route cases in the Node harness; `test-sim.sh` runs them, with
  the bridge's XCTests, on the iOS simulator (`xcodebuild test`).
- `load-each-route-module.mjs` checks that every route module loads in the iOS page.
- Launch timing and memory come from the app's own unified log (`LaunchMetrics.swift`,
  subsystem `me.aaronlau.aisystem6`, category `launch`), in Release as in Debug.
