#!/bin/sh
set -eu
cd "$(dirname "$0")"
repo="${1:-$(cd ../.. && pwd)}"
export EMILY_REVIEW_CHECKS="${EMILY_REVIEW_CHECKS:-$PWD/contracts.sql}"
modules="${EMILY_TEST_NODE_MODULES:-$PWD/node_modules}"
native="${EMILY_TEST_PG_NATIVE:-$modules/@embedded-postgres/linux-x64/native}"
pg="$native/bin"
export LD_LIBRARY_PATH="$native/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
d=$(mktemp -d /tmp/emily-extra-test.XXXXXX)
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
( umask 077; node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))" >"$d/password" )
trap 'if [ -f "$d/db/postmaster.pid" ]; then "$pg/pg_ctl" -D "$d/db" -m fast -w stop >/dev/null; fi; rm -rf -- "$d"' EXIT
"$pg/initdb" -D "$d/db" --no-locale -E UTF8 -A scram-sha-256 --pwfile="$d/password" >"$d/init.log"
"$pg/pg_ctl" -D "$d/db" -l "$d/test.log" -o "-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p $port" -w start >/dev/null || { cat "$d/test.log"; exit 1; }
NODE_PATH="$modules" node "${EMILY_DB_TEST_ENTRY:-$PWD/replay-local.cjs}" "$port" "$d/db" "$(id -un)" "$repo"
