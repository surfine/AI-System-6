#!/bin/zsh
# Cold-launch the in-process spike N times on a simulator and collect: the page/native timeline JSON,
# and the resident/physical footprint of the app and its WebContent + Networking processes (host `footprint`).
# Usage: tooling/ios-spike/run-sim.sh <udid> <app-path> <runs> <out-dir>
set -u
U=$1; APP=$2; RUNS=$3; OUT=$4; BID=me.aaronlau.aisystem6
MODE=${5:-AISystem6InProcess}   # AISystem6InProcess | AISystem6Baseline
mkdir -p "$OUT"
xcrun simctl bootstatus "$U" -b >/dev/null 2>&1
xcrun simctl install "$U" "$APP"
C=$(xcrun simctl get_app_container "$U" $BID data)
rm -f "$C"/Documents/spike-inproc-*.json
for i in $(seq 1 "$RUNS"); do
  xcrun simctl terminate "$U" $BID >/dev/null 2>&1; sleep 2
  xcrun simctl launch "$U" $BID -$MODE YES >/dev/null
  until [ -f "$C/Documents/spike-inproc-$i.json" ]; do sleep 1; done
  sleep 3   # let the desk settle, then sample memory
  {
    echo "== run $i"
    for pid in $(ps -axo pid,comm | grep -E "/AISystem6$|com.apple.WebKit.(WebContent|Networking|GPU)$" | awk '{print $1}'); do
      name=$(ps -o comm= -p $pid | sed 's|.*/||'); fp=$(footprint -p $pid 2>/dev/null | grep -E "Footprint:" | head -1)
      echo "$pid $name $fp"
    done
  } >> "$OUT/memory.txt"
  cp "$C/Documents/spike-inproc-$i.json" "$OUT/run-$i.json"
done
echo done
