# Deploy

One always-on Fly.io machine in Sydney, reachable only from the tailnet. No
public address. A shared 256 MB machine is about US$2.19 a month and its 1 GB
volume US$0.15.

The container runs `tailscaled` and the server. `tailscale serve` publishes the
server at `https://wiki.<tailnet>.ts.net` and tells it who is asking. The volume
at `/data` keeps the Tailscale identity and the server's clone of the docs.

## First deploy

1. Sign in with `fly auth login`.
2. In the Tailscale admin console, add `"tag:wiki": ["autogroup:admin"]` to
   `tagOwners`, then create an auth key: reusable, not ephemeral, tagged
   `tag:wiki`. MagicDNS and HTTPS certificates must be on.
3. Create a key that can write to the docs repository and nothing else:

   ```bash
   ssh-keygen -t ed25519 -N "" -C cursedwolf-wiki -f docs-key
   gh repo deploy-key add docs-key.pub --repo kirsten-schelling/cursedwolf-docs --title cursedwolf-wiki --allow-write
   ```

4. Create the app, volume and secrets, then delete both key files:

   ```bash
   fly apps create cursedwolf-wiki
   fly volumes create wiki_data --size 1 --region syd --app cursedwolf-wiki
   fly secrets set --app cursedwolf-wiki --stage TS_AUTHKEY="tskey-auth-..." DOCS_DEPLOY_KEY="$(cat docs-key)"
   rm docs-key docs-key.pub
   ```

5. Run `fly deploy --ha=false`. One machine only: two would fight over one
   Tailscale identity and both write to the docs.
6. Check that `fly ips list --app cursedwolf-wiki` is empty, then open
   `https://wiki.<tailnet>.ts.net` with Tailscale connected.

If it does not load, read `fly logs --app cursedwolf-wiki`. The first
`tailscale serve` may print a link to approve.

## Later deploys

Run `fly deploy`, or the Deploy workflow by hand. The workflow needs a
`FLY_API_TOKEN` repository secret:

```bash
fly tokens create deploy --app cursedwolf-wiki | gh secret set FLY_API_TOKEN --repo kirsten-schelling/cursedwolf-wiki
```
