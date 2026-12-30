#!/bin/bash
# Installs the test version on a running emulator, opens it, and takes pictures online and in flight mode.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/pictures
APP=gr.emilynailbar.app
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
show() { # name, seconds
  adb shell am start -W -n $APP/.MainActivity
  sleep "$2"
  adb exec-out screencap -p > "build/pictures/$1.png"
  adb shell pidof $APP || { echo "The app closed by itself ($1)"; adb logcat -d -t 200 AndroidRuntime:E '*:S'; exit 1; }
}
# The start screen with the salon's name, before the page is there (-W would wait until it has gone).
adb shell am start -n $APP/.MainActivity
for i in 1 2 3 4; do sleep 1; adb exec-out screencap -p > "build/pictures/start-$i.png"; done
show live-early 30
show live 60
adb logcat -d | grep -iE "Capacitor/Console|chromium.*(ERR|error)" | tail -40 || true
adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true
adb shell ping -c 2 fmrnqepyyjucnfbrqawl.supabase.co || true
adb shell am force-stop $APP
adb shell cmd connectivity airplane-mode enable
sleep 3
show offline 12
adb shell cmd connectivity airplane-mode disable
