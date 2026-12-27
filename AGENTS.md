# AGENTS.md

Instructions for agents and engineers. Read `docs/architecture.md` before
changing the API, saving or the docs layout, and `docs/ux-spec.md` before
changing the interface.

## Commands

```bash
cargo run -p server            # API on 127.0.0.1:8080
npm --prefix web run dev       # web app on 127.0.0.1:5173, proxying to the API
cargo test --workspace
cargo clippy --all-targets -- -D warnings
npm --prefix web test
npm --prefix web run test:contract   # the real server against the oRPC contract
npm --prefix web run lint
npm --prefix web run typecheck
npm --prefix web run format
npm --prefix web run knip      # unused files, exports and dependencies
```

## Constraints

- Use public packages only.
- Never lose or rewrite text the person did not edit.
- A save replies with success only after GitHub has the commit.
- Reading and editing work at 320px wide and with a keyboard alone.

## Layout

- `server/src/`: `routes/` (one file per resource), `git/` (every Git call, one
  exported function per file), `pages/` (paths, front matter, link rewriting).
- `web/src/`: `contract/` (the oRPC contract and Zod schemas), `routes/`, `features/<name>/` (screens and logic), `ui/` (generic
  components, imported as `#ui/`), `lib/`.

## Naming

- Web files are kebab-case with named exports only and no `index.ts` barrels.
  Each file is named after its one primary export. Tests sit beside the file.
- Order a module as imports, the primary export, then private helpers in call
  order.
- Name nothing `Utils`, `Helper`, `Manager` or `V2`.
- Start functions with the verb for their kind: `load` reads, `parse` turns
  outside data into types, `to` maps one shape to another.

## Boundaries

Validate data once, where it enters. Past that the types are the contract. Do
not swallow errors: where a missing value means a bug, fail. Model variants as
discriminated unions.

## Comments

Default to none. Comment only on a surprise in a system outside this repository.
Never write history or project state in a comment.

## Commits

Conventional Commits with a scope: `web`, `server`, `deploy` or `repo`. A doc
states only the current state; update it in the change that makes it false.
