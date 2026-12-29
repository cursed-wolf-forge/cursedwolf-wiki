# cursedwolf-wiki

A private wiki for two. Pages are Markdown files in a separate repository, edited
visually or as Markdown, and served by a small Rust server over Tailscale.

- [Architecture](docs/architecture.md)
- [UX spec](docs/ux-spec.md)
- [Deploy](docs/deploy.md)

## Run it locally

```bash
npm --prefix web ci
npm --prefix web run build
WIKI_DOCS_REMOTE=https://github.com/cursed-wolf-forge/cursedwolf-docs.git cargo run -p server
```

Open http://127.0.0.1:8080.
