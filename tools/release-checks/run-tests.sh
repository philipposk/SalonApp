#!/bin/sh
# Builds a throwaway database from supabase/migrations, then runs every file in supabase/tests on its own fresh copy.
# Usage (not as root): npm ci && sh run-tests.sh [test name ...]   Needs psql. Never point it at a real database.
set -eu
cd "$(dirname "$0")"
repo="$(cd ../.. && pwd)"
native="$PWD/node_modules/@embedded-postgres/linux-x64/native"
d=$(mktemp -d /tmp/emily-db-test.XXXXXX)
trap '[ ! -f "$d/db/postmaster.pid" ] || LD_LIBRARY_PATH="$native/lib" "$native/bin/pg_ctl" -D "$d/db" -m immediate -w stop >/dev/null; rm -rf -- "$d"' EXIT
port=$(node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
( export LD_LIBRARY_PATH="$native/lib"
  "$native/bin/initdb" -D "$d/db" -U postgres --no-locale -E UTF8 -A trust >"$d/log"
  "$native/bin/pg_ctl" -D "$d/db" -l "$d/log" -o "-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c fsync=off -p $port" -w start >/dev/null )
export PGHOST=127.0.0.1 PGPORT="$port" PGUSER=postgres PGOPTIONS='-c client_min_messages=warning'
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
sql -d postgres -c 'create database base'
sql -d base -f platform-stubs.sql
# One session, as in production: the early files rely on settings of the ones before them.
for f in "$repo"/supabase/migrations/*.sql; do echo "\\i '$f'"; done >"$d/all.sql"
sql -d base -f "$d/all.sql" >/dev/null
echo "ok   $(ls "$repo"/supabase/migrations/*.sql | wc -l | tr -d ' ') migrations"
[ -z "${EMILY_FINGERPRINT:-}" ] || sql -At -d base -f fingerprint.sql >"$EMILY_FINGERPRINT"
failed=0
for f in "$repo"/supabase/tests/*.sql; do
  n=$(basename "$f" .sql)
  [ $# -eq 0 ] || case " $* " in *" $n "*) ;; *) continue ;; esac
  sql -d postgres -c 'drop database if exists t' -c 'create database t template base'
  if sql -d t -f "$f" >"$d/out" 2>&1; then echo "ok   $n"; else failed=$((failed + 1)); echo "FAIL $n"; grep -m3 -A3 -E 'ERROR|FATAL' "$d/out" || tail -5 "$d/out"; fi
done
[ "$failed" -eq 0 ] || { echo "$failed failed"; exit 1; }
