# Deploy

[cursedwolf-hub](https://github.com/kirsten-schelling/cursedwolf-hub) runs the wiki on
one Fly.io machine with our other apps, at `https://wiki.<tailnet>.ts.net`. It has no
public address. The hub's README covers the machine, its secrets and its Tailscale setup.

- A push to `main` publishes `ghcr.io/kirsten-schelling/cursedwolf-wiki` once CI
  passes, then calls the hub's deploy workflow with the `FLY_API_TOKEN` secret.
- The image holds `/wiki`: the server, and GitHub's host keys for reaching the docs
  repository.

If the wiki needs a new setting, set it in the hub's `start.sh`.
