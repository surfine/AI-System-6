#!/bin/zsh
# Release cold start, first input and memory on a physical iPhone (the phone must be UNLOCKED).
# The unit tests (@testable, Debug only) are not built: Release has no testability.
# Needs the owner's signing team: DEVELOPMENT_TEAM=<team> tooling/ios-routes/measure-device.sh <udid> [runs] [out]
#  1. builds the Release app and the UI test runner for the device (automatic signing),
#  2. runs FirstInputUITests `runs` times (each a cold launch, the desk to ready, one tap),
#  3. copies Documents/launch-metrics.ndjson off the phone and prints the medians.
# The Release app carries no probe: the numbers are LaunchMetrics' own (-AISystem6RecordLaunch YES).
set -eu
UDID=${1:?usage: DEVELOPMENT_TEAM=<team> measure-device.sh <udid> [runs] [out]}
RUNS=${2:-7}
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT=${3:-$ROOT/dist/ios-device-measure}
: "${DEVELOPMENT_TEAM:?set DEVELOPMENT_TEAM to the signing team}"
SHELL_DIR="$ROOT/platform/ios/AISystem6Shell"
BID=me.aaronlau.aisystem6
mkdir -p "$OUT"
(cd "$SHELL_DIR" && xcodegen generate --quiet)
xcodebuild build-for-testing -project "$SHELL_DIR/AISystem6Shell.xcodeproj" -scheme AISystem6ShellDevice -configuration Release \
  -destination "id=$UDID" -derivedDataPath "$OUT/DerivedData" -allowProvisioningUpdates DEVELOPMENT_TEAM="$DEVELOPMENT_TEAM" \
  > "$OUT/build.log" 2>&1 || { tail -30 "$OUT/build.log"; exit 1; }
APP=$(find "$OUT/DerivedData/Build/Products/Release-iphoneos" -maxdepth 1 -name "AISystem6.app" | head -1)
echo "Release app: $APP ($(du -sh "$APP" | cut -f1))"
# The Release bundle must not carry the spike's measurement files.
for f in spike-probe.js inproc-probe.js SpikeAssets; do [ ! -e "$APP/$f" ] || { echo "error: $f is in the Release bundle"; exit 1; }; done
xcrun devicectl device uninstall app --device "$UDID" "$BID" >/dev/null 2>&1 || true
for i in $(seq 1 "$RUNS"); do
  xcodebuild test-without-building -project "$SHELL_DIR/AISystem6Shell.xcodeproj" -scheme AISystem6ShellDevice -configuration Release \
    -destination "id=$UDID" -derivedDataPath "$OUT/DerivedData" -only-testing:AISystem6ShellUITests/FirstInputUITests \
    DEVELOPMENT_TEAM="$DEVELOPMENT_TEAM" > "$OUT/run-$i.log" 2>&1 || { echo "run $i failed (is the phone unlocked?)"; tail -20 "$OUT/run-$i.log"; exit 2; }
  echo "run $i done"
done
xcrun devicectl device copy from --device "$UDID" --domain-type appDataContainer --domain-identifier "$BID" \
  --source Documents/launch-metrics.ndjson --destination "$OUT/launch-metrics.ndjson" >/dev/null
node "$ROOT/tooling/ios-routes/summarize-launch.mjs" "$OUT/launch-metrics.ndjson"
