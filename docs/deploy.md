# Deploy

The wiki runs on the Fly.io machine that already runs
[meal-roulette](https://github.com/kirsten-schelling/meal-roulette), because one
machine costs less than two. The wiki and the hub are each a device of their own
on the tailnet, at `https://wiki.<tailnet>.ts.net` and `https://hub.<tailnet>.ts.net`,
and neither has a public address.

- CI builds an image holding `/wiki`: the server, the hub's files, `start.sh` and
  GitHub's host keys. It publishes it as `ghcr.io/kirsten-schelling/cursedwolf-wiki`.
- The `meal-roulette` image copies `/wiki` in, and its `start.sh` starts this one
  beside its own server. If the wiki stops, it starts again on its own and
  `meal-roulette` keeps running.
- `start.sh` runs a `tailscaled` for each of the two. `tailscale serve` passes the
  wiki's requests to the server's Unix socket, and serves the hub's files itself.
  No port is open.
- On the volume, `/data/tailnet` keeps the two Tailscale identities and `/data/wiki`
  the clone of the docs.

## Deploying

A push to `main` deploys once CI passes, in a few minutes. The `deploy` job takes
the image the machine is running, replaces `/wiki` in it, and deploys that, so
`meal-roulette` itself stays as it was. Avoid deploying both at the same moment:
the later one could put back the other's previous version. It needs the
`FLY_API_TOKEN` secret:

```bash
fly tokens create deploy --app meal-roulette --name cursedwolf-wiki | gh secret set FLY_API_TOKEN --repo kirsten-schelling/cursedwolf-wiki
```

## Secrets

Both live on the `meal-roulette` Fly app.

- `TS_AUTHKEY` joins the wiki and the hub to the tailnet the first time. It is the key
  `meal-roulette` uses. After that the identity on the volume is enough.
- `WIKI_DEPLOY_KEY` is a key that can write to the docs repository and nothing else:

  ```bash
  ssh-keygen -t ed25519 -N "" -C cursedwolf-wiki -f docs-key
  gh repo deploy-key add docs-key.pub --repo kirsten-schelling/cursedwolf-docs --title cursedwolf-wiki --allow-write
  fly secrets set --app meal-roulette --stage WIKI_DEPLOY_KEY="$(cat docs-key)"
  rm docs-key docs-key.pub
  ```

## The hub

`hub/` is an installable page that opens each tool in a frame, under a bar that
leads back. To add a tool, add it to the list in `hub/hub.js` under its device name
on the tailnet. The tool must allow `https://hub.<tailnet>.ts.net` to frame it: leave
out `X-Frame-Options`, and name the hub in `frame-ancestors` if it sends one.

## If it does not load

Read `fly logs --app meal-roulette`. A device tagged in Tailscale has no person
behind it, so the wiki answers 401 there: sign that device in as a person.
