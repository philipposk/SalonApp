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
show live 30
adb logcat -d | grep -iE "Capacitor.*(Error|Unable)" | tail -20 || true
adb shell am force-stop $APP
adb shell cmd connectivity airplane-mode enable
sleep 3
show offline 12
adb shell cmd connectivity airplane-mode disable
