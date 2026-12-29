# Deploy

[cursedwolf-hub](https://github.com/kirsten-schelling/cursedwolf-hub) runs the wiki on
one Fly.io machine with our other apps, at `https://wiki.<tailnet>.ts.net`. It has no
public address. The hub's README covers the machine, its secrets and its Tailscale setup.

- A push to `main` tests and publishes `ghcr.io/kirsten-schelling/cursedwolf-wiki` once
  the other tests pass. The hub looks for a new image every 15 minutes and deploys it.
- The image holds `/wiki`: the server, GitHub's host keys for reaching the docs
  repository, and `start.sh`, which sets the wiki's settings.
