#!/usr/bin/env bash
# Builds the site, serves the static output, waits for it to respond, then
# runs the Cypress suite against it. Reproduces production rendering more
# faithfully than the Vite dev server (see CLAUDE.md's "Rendering Model"
# section: this app is prerendered at build time with ssr:false, and the dev
# server's per-request SSR is not representative of that).
set -euo pipefail

cd "$(dirname "$0")/.."

yarn build

# Pick a free port at run time so concurrent runs (other worktrees, other
# workers) never share a server. 4173 stays only as the default for a hand-run
# `cypress open` or `yarn e2e:serve`.
PORT="$(node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})')"
URL="http://localhost:$PORT"
echo "e2e: serving build on $URL"

# Stops the server and waits until it is gone. The server is "$!": nothing else
# here runs in the background. "$!" is unset until the server starts.
stop_server() {
  set +u
  local server=$!
  set -u
  [ -n "$server" ] || return 0
  for signal in TERM KILL; do
    kill "-$signal" -- "-$server" 2>/dev/null || return 0
    for _ in $(seq 1 50); do
      kill -0 -- "-$server" 2>/dev/null || return 0
      sleep 0.1
    done
  done
  echo "Static server is still running on $URL (process group $server)" >&2
}
trap stop_server EXIT

# The yarn launcher runs the repository's own Yarn release in a child process,
# and a kill of the launcher stops there. "set -m" gives the launcher and all it
# starts one process group, which stop_server stops whole.
set -m
PORT="$PORT" yarn e2e:serve </dev/null &
set +m

for _ in $(seq 1 60); do
  if ! kill -0 "$!" 2>/dev/null; then
    echo "Static server exited before responding on $URL" >&2
    exit 1
  fi
  if curl -sf "$URL" >/dev/null 2>&1; then
    CYPRESS_BASE_URL="$URL" yarn cy:run
    exit $?
  fi
  sleep 1
done

echo "Timed out waiting for $URL to respond" >&2
exit 1
