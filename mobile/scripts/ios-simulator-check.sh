#!/bin/bash
# Builds the app for the iPhone simulator, opens it, and takes pictures with and without the website reachable.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/pictures
# The log travels with the pictures, so a run that hangs still shows where it stopped.
exec > >(tee build/pictures/log.txt) 2>&1
step() { echo "[$(date +%T)] $*"; }
# macOS has no "timeout" command. A simulator that hangs must fail the check, not block it.
limit() { local s=$1; shift; step "$*" >&2; perl -e 'alarm shift; exec @ARGV' "$s" "$@"; }
step "looking for the simulator"
UDID=$(limit 180 xcrun simctl list devices available -j | python3 -c "
import json,sys
d=json.load(sys.stdin)['devices']
print([x['udid'] for k in sorted(d) for x in d[k] if x['name']=='iPhone 17 Pro Max'][-1])")
build() {
  step "building"
  limit 600 xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath build/dd CODE_SIGNING_ALLOWED=NO 2>&1 | grep -E "error:|BUILD" | tail -20
}
show() { # name, seconds
  limit 180 xcrun simctl install "$UDID" build/dd/Build/Products/Debug-iphonesimulator/App.app
  limit 180 xcrun simctl launch "$UDID" gr.emilynailbar.app
  sleep "$2"
  limit 120 xcrun simctl io "$UDID" screenshot "build/pictures/$1.png"
  # Still running? A crash would have ended it.
  limit 60 xcrun simctl spawn "$UDID" launchctl list | grep gr.emilynailbar.app >/dev/null || { echo "The app closed by itself ($1)"; exit 1; }
}
build
limit 180 xcrun simctl boot "$UDID"
limit 600 xcrun simctl bootstatus "$UDID" > build/boot.log || { tail -5 build/boot.log; echo "The simulator did not start"; exit 1; }
show live 30
limit 60 xcrun simctl terminate "$UDID" gr.emilynailbar.app
# The same app pointed at an address that doesn't exist: the offline screen must appear.
cp ios/App/App/capacitor.config.json build/config.keep
cp ios/App/App/public/offline.html build/offline.keep
trap 'mv build/config.keep ios/App/App/capacitor.config.json; mv build/offline.keep ios/App/App/public/offline.html' EXIT
sed -i '' 's#https://emilynailbar.gr"#https://nowhere.emilynailbar.invalid"#' ios/App/App/capacitor.config.json
# The offline page itself goes back to the real site as soon as it answers, so it gets the same address.
sed -i '' 's#https://emilynailbar.gr/#https://nowhere.emilynailbar.invalid/#' ios/App/App/public/offline.html
build
show offline 15
