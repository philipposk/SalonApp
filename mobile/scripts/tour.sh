#!/bin/bash
# Uses the app like a client on a running simulator or emulator, with Maestro (https://docs.maestro.dev), and keeps pictures.
# The Android job hides "isn't responding" windows: without a graphics card even the launcher gets them.
# Every part runs even when an earlier one failed. Nothing is booked.
#   tour.sh android|ios
set -uo pipefail
cd "$(dirname "$0")/../tour"
OUT=$PWD/../build/tour; mkdir -p "$OUT"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=400000
bad=()
for f in [1-6]-*.yaml 7-*-$1.yaml 8-*-$1.yaml; do
  (cd "$OUT" && maestro test --debug-output "$OUT/log-${f%.yaml}" --flatten-debug-output "$OLDPWD/$f") || bad+=("$f")
done
[ ${#bad[@]} = 0 ] || { echo "These parts failed: ${bad[*]}"; exit 1; }
