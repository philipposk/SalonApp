#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
d=$(mktemp -d)
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:48373 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture-anon NEXT_PUBLIC_DEVICE_BOOKINGS=0 NEXT_TELEMETRY_DISABLED=1
echo 'module.exports = new Proxy({}, {get:()=> "@font-face { font-family: Fixture; src: local(Arial); font-style: normal; font-weight: 400; }"})' > "$d/fonts.cjs"
export NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$d/fonts.cjs"
node tools/priority-mobile/fixture.cjs > "$d/fixture.log" 2>&1 & fixture=$!
(cd site && exec ./node_modules/.bin/next dev --hostname 127.0.0.1 --port 48374) > "$d/next.log" 2>&1 & app=$!
trap 'kill "$app" "$fixture" 2>/dev/null || true' EXIT
for i in $(seq 1 80);do if grep -q 'Ready in' "$d/next.log";then break;fi;sleep .25;done
python3 tools/priority-mobile/browser.py || { tail -30 "$d/next.log";cat "$d/fixture.log";exit 1; }
