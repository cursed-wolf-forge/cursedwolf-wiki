#!/bin/sh
# The hub runs this. Tailscale passes requests to the socket, which nothing else can reach.
set -eu

key=/run/wiki/deploy_key
(umask 077 && printf '%s\n' "$WIKI_DEPLOY_KEY" > "$key")
unset WIKI_DEPLOY_KEY

export GIT_SSH_COMMAND="ssh -i $key -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/wiki/known_hosts"
export WIKI_BIND=unix:/run/wiki/http.sock
export WIKI_DOCS_DIR=/data/wiki/docs
export WIKI_DOCS_REMOTE=git@github.com:cursed-wolf-forge/cursedwolf-docs.git
export WIKI_IDENTITY=tailscale
exec /wiki/server
