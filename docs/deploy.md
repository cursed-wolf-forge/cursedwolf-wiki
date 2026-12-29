# Deploy

[cursedwolf-hub](https://github.com/cursed-wolf-forge/cursedwolf-hub) runs the wiki on
one Fly.io machine with our other apps, at `https://wiki.<tailnet>.ts.net`. It has no
public address. The hub's README covers the machine, its secrets and its Tailscale setup.

- A push to `main` builds and tests the image once the other tests pass, sends its
  `/wiki` folder to the machine and restarts the wiki. No other app restarts. If the new
  version does not answer, the machine goes back to the one before and the run fails.
- `/wiki` holds the server, GitHub's host keys for reaching the docs
  repository, and `start.sh`, which sets the wiki's settings.
