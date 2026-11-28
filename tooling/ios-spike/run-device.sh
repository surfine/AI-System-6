#!/bin/zsh
# Cold-launch the spike on a physical iPhone N times (the phone must be UNLOCKED) and pull the timeline JSON.
# Build first:  xcodebuild -project platform/ios/AISystem6Shell/AISystem6Shell.xcodeproj -scheme AISystem6Shell -configuration Debug \
#   -destination id=<udid> -derivedDataPath /tmp/ais6-dd-dev -allowProvisioningUpdates DEVELOPMENT_TEAM=<team> PRODUCT_BUNDLE_IDENTIFIER=me.aaronlau.aisystem6.p4spike build
# Usage: tooling/ios-spike/run-device.sh <udid> <app-path> <runs> <out-dir> [AISystem6InProcess|AISystem6Baseline]
set -u
D=$1; APP=$2; RUNS=$3; OUT=$4; MODE=${5:-AISystem6InProcess}; BID=me.aaronlau.aisystem6.p4spike
mkdir -p "$OUT"
xcrun devicectl device install app --device "$D" "$APP" >/dev/null || exit 1
for i in $(seq 1 "$RUNS"); do
  xcrun devicectl device process launch --device "$D" --terminate-existing $BID -- -$MODE YES >/dev/null || { echo "launch failed (is the phone unlocked?)"; exit 2; }
  sleep 12
  xcrun devicectl device copy from --device "$D" --domain-type appDataContainer --domain-identifier $BID --source "Documents/spike-inproc-$i.json" --destination "$OUT/run-$i.json" >/dev/null 2>&1 \
    || xcrun devicectl device copy from --device "$D" --domain-type appDataContainer --domain-identifier $BID --source "Documents/spike-inproc-1.json" --destination "$OUT/run-$i.json"
  xcrun devicectl device process terminate --device "$D" --pid "$(xcrun devicectl device info processes --device "$D" 2>/dev/null | awk -v b=$BID '$0 ~ b {print $1; exit}')" >/dev/null 2>&1
done
