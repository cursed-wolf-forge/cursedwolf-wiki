#!/bin/sh
# Runs beside meal-roulette on its machine, as a separate tailnet device named wiki.
set -eu
umask 077

run=/run/wiki
mkdir -p "$run" /data/wiki/tailscale
printf '%s\n' "$WIKI_DEPLOY_KEY" > "$run/deploy_key"
unset WIKI_DEPLOY_KEY

tailscaled \
  --tun=userspace-networking \
  --port=0 \
  --statedir=/data/wiki/tailscale \
  --socket="$run/tailscaled.sock" &
tailscaled=$!

tailscale --socket="$run/tailscaled.sock" up --auth-key="$TS_AUTHKEY" --hostname=wiki
unset TS_AUTHKEY
tailscale --socket="$run/tailscaled.sock" serve --bg "unix:$run/http.sock"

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
  kill "$tailscaled" 2>/dev/null || true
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
