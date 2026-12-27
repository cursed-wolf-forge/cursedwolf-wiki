# Deploy

[cursedwolf-hub](https://github.com/kirsten-schelling/cursedwolf-hub) runs the wiki on
one Fly.io machine with our other apps, at `https://wiki.<tailnet>.ts.net`. It has no
public address. The hub's README covers the machine, its secrets and its Tailscale setup.

- A push to `main` calls the hub's `publish.yml` once the tests pass. It tests and
  publishes `ghcr.io/kirsten-schelling/cursedwolf-wiki`, then deploys the hub.
- The image holds `/wiki`: the server, GitHub's host keys for reaching the docs
  repository, and `start.sh`, which sets the wiki's settings.
