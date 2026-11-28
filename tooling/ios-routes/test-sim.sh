#!/bin/sh
# The iOS route acceptance: AISystem6ShellTests on the iOS simulator with `xcodebuild test`,
# against the upstream fixtures served from this Mac (the simulator reaches 127.0.0.1 directly).
#
# Usage: tooling/ios-routes/test-sim.sh [simulator name or udid] [-only-testing:...]
#   default simulator: "iPhone 18 Pro" on iOS 27.2
# Before: npm run build:pages-static && node tooling/build-ios-web-payload.mjs (the app payload,
# including Generated/ios-routes.js). The script regenerates the Xcode project from project.yml.
set -eu
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SHELL_DIR="$ROOT/platform/ios/AISystem6Shell"
DEVICE="${1:-iPhone 18 Pro}"
[ $# -gt 0 ] && shift
OUT="${AISYSTEM6_TEST_OUT:-$ROOT/dist/ios-route-tests}"
mkdir -p "$OUT"
[ -s "$SHELL_DIR/Generated/ios-routes.js" ] || { echo "error: Generated/ios-routes.js missing; run node tooling/build-ios-web-payload.mjs" >&2; exit 1; }

PORT_FILE="$OUT/upstream.json"
node "$ROOT/tooling/ios-routes/upstream-fixtures.mjs" 0 > "$PORT_FILE" 2> "$OUT/upstream.log" &
UPSTREAM_PID=$!
trap 'kill $UPSTREAM_PID 2>/dev/null || true' EXIT INT TERM
for _ in $(seq 1 100); do grep -q '"ready"' "$PORT_FILE" 2>/dev/null && break; sleep 0.1; done
PORT=$(sed -n 's/.*"port":\([0-9]*\).*/\1/p' "$PORT_FILE")
[ -n "$PORT" ] || { echo "error: the upstream fixtures did not start" >&2; cat "$OUT/upstream.log" >&2; exit 1; }
echo "upstream fixtures on 127.0.0.1:$PORT"

(cd "$SHELL_DIR" && xcodegen generate --quiet)
case "$DEVICE" in
  *-*-*-*-*) DEST="platform=iOS Simulator,id=$DEVICE" ;;
  *) DEST="platform=iOS Simulator,name=$DEVICE,OS=27.2" ;;
esac
RESULT="$OUT/AISystem6ShellTests.xcresult"
rm -rf "$RESULT"
TEST_RUNNER_AISYSTEM6_TEST_UPSTREAM="http://127.0.0.1:$PORT" \
xcodebuild test -project "$SHELL_DIR/AISystem6Shell.xcodeproj" -scheme AISystem6Shell -configuration Debug \
  -destination "$DEST" -derivedDataPath "$OUT/DerivedData" -resultBundlePath "$RESULT" \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= "$@" 2>&1 | tee "$OUT/xcodebuild-test.log" | grep -E "Test Case|error:|passed|failed|ROUTE-|^(OK|NO|RED|SURVIVED|EXEMPT) |\*\* TEST" || true
STATUS=$(grep -c '\*\* TEST SUCCEEDED \*\*' "$OUT/xcodebuild-test.log" || true)
[ "$STATUS" -ge 1 ] && echo "AISystem6ShellTests: TEST SUCCEEDED" || { echo "AISystem6ShellTests: TEST FAILED (log $OUT/xcodebuild-test.log)"; exit 1; }
