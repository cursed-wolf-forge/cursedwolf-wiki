#!/bin/sh
set -eu

mkdir -p /data/tailscale /var/run/tailscale /run/wiki
umask 077
printf '%s\n' "$DOCS_DEPLOY_KEY" > /run/wiki/deploy_key
unset DOCS_DEPLOY_KEY
export GIT_SSH_COMMAND="ssh -i /run/wiki/deploy_key -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes"

tailscaled \
  --tun=userspace-networking \
  --state=/data/tailscale/tailscaled.state \
  --socket=/var/run/tailscale/tailscaled.sock &

tailscale up --auth-key="$TS_AUTHKEY" --hostname=wiki
unset TS_AUTHKEY

tailscale serve --bg 8080

exec /app/server
