#!/bin/sh
# Runs beside meal-roulette on its machine. The wiki and the hub are each a tailnet device of their own.
set -eu
umask 077

run=/run/wiki
mkdir -p "$run"
printf '%s\n' "$WIKI_DEPLOY_KEY" > "$run/deploy_key"
unset WIKI_DEPLOY_KEY

devices=
join() {
  mkdir -p "/data/tailnet/$1"
  tailscaled \
    --tun=userspace-networking \
    --port=0 \
    --statedir="/data/tailnet/$1" \
    --socket="$run/$1.sock" &
  devices="$devices $!"
  tailscale --socket="$run/$1.sock" up --auth-key="$TS_AUTHKEY" --hostname="$1" --timeout=60s &&
    tailscale --socket="$run/$1.sock" serve --bg "$2"
}
join wiki "unix:$run/http.sock"
join hub /wiki/hub || echo "The hub could not join the tailnet." >&2
unset TS_AUTHKEY

export GIT_SSH_COMMAND="ssh -i $run/deploy_key -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/wiki/known_hosts"
export WIKI_BIND="unix:$run/http.sock"
export WIKI_DOCS_DIR=/data/wiki/docs
export WIKI_DOCS_REMOTE=git@github.com:kirsten-schelling/cursedwolf-docs.git
export WIKI_IDENTITY=tailscale

server=
stop() {
  trap - TERM
  if [ -n "$server" ]; then
    kill -TERM "$server" 2>/dev/null || true
    wait "$server" || true
  fi
  # shellcheck disable=SC2086 # a list of process ids
  kill $devices 2>/dev/null || true
  exit 0
}
trap stop TERM

while :; do
  /wiki/server &
  server=$!
  wait "$server" || true
  echo "The wiki server stopped. Starting it again in 5 seconds." >&2
  sleep 5 &
  wait $! || true
done
