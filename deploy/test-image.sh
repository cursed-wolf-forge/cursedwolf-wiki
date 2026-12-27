#!/bin/bash
# Reads and saves a page through the socket of the image in $IMAGE, as Tailscale Serve does.
set -euo pipefail
cd "$(mktemp -d)"
trap 'docker logs wiki' ERR

git init -q -b main seed
mkdir seed/garden run
printf -- '---\ntitle: Home\n---\n\nHello\n' > seed/README.md
printf -- '---\ntitle: Garden\n---\n\nBeds\n' > seed/garden/README.md
git -C seed add .
git -C seed -c user.name=Seed -c user.email=seed@example.com commit -q -m seed
git clone -q --bare seed docs.git
sudo chown -R root:root docs.git
docker run -d --name wiki --memory 256m --memory-swap 256m -v "$PWD/docs.git:/docs.git" -v "$PWD/run:/run/wiki" \
  -e WIKI_BIND=unix:/run/wiki/http.sock -e WIKI_DOCS_REMOTE=/docs.git -e WIKI_DOCS_DIR=/data/docs \
  -e WIKI_IDENTITY=tailscale "$IMAGE"
ask() { sudo curl -s --unix-socket run/http.sock -H 'X-Forwarded-Host: wiki.example.ts.net' "$@"; }
who=(-H 'Tailscale-User-Login: kit@example.com' -H 'Tailscale-User-Name: Kit')
for _ in $(seq 20); do ask -f "${who[@]}" 'http://localhost/api/page?path=garden' > page.json && break; sleep 1; done
grep Beds page.json
ask -f http://localhost/garden | grep '<div id'
ask -f -o /dev/null -D - http://localhost/ | grep 'frame-ancestors https://hub.example.ts.net'
test "$(ask -o /dev/null -w '%{http_code}' http://localhost/api/me)" = 401
jq '{markdown: (.markdown + "Peas\n"), baseBlob: .blob}' page.json > save.json
save() { ask -o /dev/null -w '%{http_code}' "${who[@]}" -X PUT -H 'X-Wiki: 1' -H 'Content-Type: application/json' -H "Origin: $1" --data @save.json 'http://localhost/api/page?path=garden'; }
test "$(save https://elsewhere.example.com)" = 403
test "$(save https://wiki.example.ts.net)" = 200
sudo git -c safe.directory='*' -C docs.git log -1 --format='%an <%ae> %cn' main | grep 'Kit <kit@example.com> Cursed Wolf Wiki'
docker restart wiki
for _ in $(seq 20); do ask -f "${who[@]}" 'http://localhost/api/page?path=garden' > page.json && break; sleep 1; done
grep Peas page.json
docker run --rm "$IMAGE" sh -c 'sh -n /wiki/start.sh && ssh-keygen -F github.com -f /wiki/known_hosts > /dev/null'
docker stats --no-stream wiki
