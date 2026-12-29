#!/bin/bash
# Opens the app in the iPhone simulator and takes pictures with and without the website reachable.
# Each part is its own step in GitHub Actions, because a Mac that freezes keeps its log: the step list still shows where it stopped.
#   build    build the app for the simulator
#   boot     start the simulator
#   offline  the app pointed at an address that doesn't exist: the offline screen must appear
#   still    the live site without its moving 3D background, which the simulator has to draw without a graphics chip
#   live     the app as it ships
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/pictures
DEVICE=${DEVICE:-iPhone 17}
APP=build/dd/Build/Products/Debug-iphonesimulator/App.app
# macOS has no "timeout" command. A simulator that hangs must fail the check, not block it.
limit() { local s=$1; shift; echo "[$(date +%T)] $*" >&2; perl -e 'alarm shift; exec @ARGV' "$s" "$@"; }
udid() {
  limit 180 xcrun simctl list devices available -j | DEVICE="$DEVICE" python3 -c "
import json,os,sys
d=json.load(sys.stdin)['devices']
print([x['udid'] for k in sorted(d) for x in d[k] if x['name']==os.environ['DEVICE']][-1])"
}
show() { # name, seconds, app
  local id; id=$(cat build/udid)
  limit 180 xcrun simctl install "$id" "$3"
  limit 180 xcrun simctl launch --terminate-running-process "$id" gr.emilynailbar.app
  sleep "$2"
  limit 120 xcrun simctl io "$id" screenshot "build/pictures/$1.png"
  # Still running? A crash would have ended it.
  limit 60 xcrun simctl spawn "$id" launchctl list | grep gr.emilynailbar.app >/dev/null || { echo "The app closed by itself ($1)"; exit 1; }
}
case "${1:-}" in
  build)
    limit 900 xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination 'generic/platform=iOS Simulator' \
      -derivedDataPath build/dd CODE_SIGNING_ALLOWED=NO 2>&1 | grep -E "error:|BUILD|xcodebuild" | tail -20 ;;
  boot)
    udid > build/udid
    limit 180 xcrun simctl boot "$(cat build/udid)"
    limit 600 xcrun simctl bootstatus "$(cat build/udid)" ;;
  offline)
    rm -rf build/offline && mkdir build/offline && cp -R "$APP" build/offline/
    # The offline page goes back to the real site as soon as it answers, so it gets the same address.
    sed -i '' 's#https://emilynailbar.gr"#https://nowhere.emilynailbar.invalid"#' build/offline/App.app/capacitor.config.json
    sed -i '' 's#https://emilynailbar.gr/#https://nowhere.emilynailbar.invalid/#' build/offline/App.app/public/offline.html
    grep -q nowhere build/offline/App.app/capacitor.config.json && grep -q nowhere build/offline/App.app/public/offline.html
    show offline 15 build/offline/App.app ;;
  still)
    rm -rf build/still && mkdir build/still && cp -R "$APP" build/still/
    sed -i '' 's#https://emilynailbar.gr"#https://emilynailbar.gr/?fx=off"#' build/still/App.app/capacitor.config.json
    grep -q 'fx=off' build/still/App.app/capacitor.config.json
    show still 30 build/still/App.app ;;
  live) show live 30 "$APP" ;;
  *) echo "Use: $0 build|boot|offline|still|live"; exit 2 ;;
esac
