#!/bin/bash
# Uses the app like a client on a running simulator or emulator, with Maestro (https://docs.maestro.dev), and keeps pictures.
# Every part runs even when an earlier one failed, and gets a second try while there is time. Nothing is booked.
#   tour.sh android|ios
set -uo pipefail
cd "$(dirname "$0")/../tour"
OUT=$PWD/../build/tour; mkdir -p "$OUT"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=400000
bad=()
# At most 9 minutes: a frozen simulator must not take the other parts with it. macOS has no "timeout" command.
part() { (cd "$OUT" && perl -e 'alarm shift; exec @ARGV; exit 127' 540 maestro test --debug-output "$OUT/log-${1%.yaml}" --flatten-debug-output "$OLDPWD/$1"); }
for f in [1-6]-*.yaml 7-*-$1.yaml 8-*-$1.yaml; do
  part "$f" || { [ $SECONDS -lt 1800 ] && part "$f"; } || bad+=("$f")
done
# Where the app was busy, when Android said it isn't responding.
[ "$1" = android ] && { adb logcat -d -b all | grep -A6 "ANR in" | head -60; adb root; sleep 5; adb pull /data/anr "$OUT/anr"; } || true
[ ${#bad[@]} = 0 ] || { echo "These parts failed: ${bad[*]}"; exit 1; }
