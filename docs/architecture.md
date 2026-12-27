# Architecture

A private wiki for two people. Pages are Markdown files in a separate Git
repository (`cursedwolf-docs`); this repository holds only the app.

- `server/`: Rust (Axum). Owns a clone of the docs repo, serves the API and the
  built web app from one binary. It makes all writes to Git.
- `web/`: React and TypeScript, built by Vite. Renders and edits Markdown.
- The app is reachable only over Tailscale. There is no login and no public
  address.

## Docs repository

A page is a folder with a `README.md`, so GitHub renders it and a move is a
folder rename. The page path is the folder path.

```text
README.md                          the wiki home page, path ""
cooking/README.md                  a top-level page, path "cooking"
cooking/birria-tacos/README.md     a child page
cooking/birria-tacos/_files/a.png  that page's attachments
.wiki/                             app and import metadata, never shown as pages
```

- Slugs match `^[a-z0-9]+(-[a-z0-9]+)*$`. The top-level slugs `api` and `files`
  are reserved for the server. Names starting `_` or `.` are never
  pages.
- Front matter holds `title` (string) and optional `order` (integer). Siblings
  sort by `order`, then title. Pages without `order` come last. Unknown keys are
  preserved.
- The title is the page's H1. Bodies start at H2.
- Links are relative and work on GitHub: `../adobo-pork/README.md`,
  `_files/a.png`.
- Files use UTF-8 and LF. The tree lists a page in another encoding, but the
  server refuses to open, save or move it, because it cannot show the text
  faithfully. It can be deleted, and moves along with a page above it.
- A page path is at most 250 bytes, counting each `/` twice, because one file
  name holds a draft's whole path.
- Allowed beyond GitHub Flavored Markdown: GitHub alerts (`> [!NOTE]`),
  `<details><summary>`, HTML tables where a table has merged cells.
- Who changed a page and when comes from Git, not front matter.

## Saving

- **Save** makes one commit on `main` and pushes it before replying. The
  local `main` and working tree move only after the push, so a failed save
  changes nothing: a success always means GitHub has it. Unchanged text makes no
  commit. CRLF in a request is stored as LF.
- **Drafts** are separate. The browser keeps each keystroke in IndexedDB, and
  sends the draft to the server after 3 seconds without typing. The server
  writes it to the branch `drafts/<person>/<path with / as __>` as one commit on
  top of the `main` commit the edit began from, replacing the previous one, and
  pushes in the background. Saving or discarding deletes the branch.
- `<person>` is the slug of the whole login, such as `kit-example-com`. The home
  page's draft is `drafts/<person>/_home` and a page that does not exist yet uses
  `drafts/<person>/_new__<draftId>`. No slug has an underscore, so neither can
  clash with a page.
- A draft that equals the saved page is deleted. Moving a page moves everyone's
  drafts of it. Deleting a page keeps them, and no other page takes the path of
  a kept draft.
- The local draft branches are the truth. Before a push the server records the
  commit in `refs/pushed/drafts/<branch>/<commit>`, and it only replaces or
  deletes a remote draft that still holds a commit it recorded
  (`--force-with-lease`). So several servers can share a docs repository, and a
  lost reply does no harm.
- When another server has written the same person's draft of the same page, the
  remote keeps that one and this server keeps its own, with `pushed` false.
- The remote's drafts are read once, while cloning, and a clone is not used until
  they are restored. A draft discarded on one server stays on any other server
  that has a copy, which pushes it again.
- **Conflicts**: a save names the blob it started from. If the page has changed,
  the server tries `git merge-file`. A clean merge is saved; an overlap returns
  409 with both versions. Nothing is overwritten silently.
- **Uploads** never replace a file that reached `main` first. The upload takes a
  free name and its links in the saved text follow, so the `page` in the reply can
  differ from what was sent. `merged` is then true.
- The server fetches every 60 seconds and before each write, so edits made on
  GitHub appear. A write waits at most 20 seconds for a fetch and then gets
  `PUSH_FAILED`; the fetch goes on for up to 15 minutes and later writes use it.
- Writes run one at a time.

## API

JSON, camelCase. Errors use oRPC's form, `{ "defined": true, "code", "status",
"message", "data"? }`, with upper-case codes such as `NOT_FOUND`, `CONFLICT` and
`PUSH_FAILED`. `path` is a
page path, URL-encoded per segment. The home page has the path "", so page
endpoints take the path as a query parameter.

| Request | Body or query | Reply |
| --- | --- | --- |
| `GET /api/me` | | `{ name, email, person, repoUrl }` |
| `GET /api/tree` | | `{ head, pages: [{ path, title, order, empty, updatedAt, updatedBy }] }` |
| `GET /api/page?path=` | | `Page` |
| `PUT /api/page?path=` | `{ markdown, baseBlob, message? }` | `{ page, merged }`, or 409 `CONFLICT` with `data: { current: { markdown, blob, updatedAt, updatedBy }, base }` |
| `POST /api/page` | `{ parent, title, markdown, draftId? }` | `Page` |
| `POST /api/page/move?path=` | `{ parent, title?, order? }` | `{ page, linksUpdated }` |
| `DELETE /api/page?path=` | | `{ deleted }`, the number of pages removed |
| `GET /api/drafts` | | `{ drafts: [{ path?, draftId?, title, savedAt }] }`, the caller's own |
| `PUT /api/draft?path=` or `?draftId=` | `{ markdown, baseBlob?, parent? }` | `{ savedAt }` |
| `GET /api/draft?draftId=` | | `Draft` |
| `DELETE /api/draft?path=` or `?draftId=` | | 204 |
| `POST /api/file?path=&name=` or `?draftId=&name=` | raw bytes, at most 20 MB | `{ url, markdownPath }` |
| `GET /files/<repo path>` | | the attachment |
| `GET /api/history?path=` | | `{ versions: [{ sha, at, by, message }] }` |
| `GET /api/version?path=&sha=` | | `{ markdown, sha, at, by }` |
| `GET /api/search-index` | | `{ head, pages: [{ path, title, markdown }] }` |
| `GET /api/health` | | `{ ok, head, lastFetchAt, lastFetchError }` |

`web/src/contract/` defines the API: an oRPC contract nested by resource, with a
Zod schema for every input, reply and error. The web app calls the server
through oRPC's OpenAPI link, which checks replies against it. The server
implements the same shapes in `server/src/api_types.rs`, and
`npm --prefix web run test:contract` runs the real server and validates every
endpoint against the contract, so the two cannot drift. The two shapes that
matter most:

```ts
type Page = {
  path: string; title: string; markdown: string; // the whole file, front matter included
  blob: string; updatedAt: string; updatedBy: string; draft: Draft | null;
};
type Draft = { markdown: string; baseBlob: string | null; parent: string | null; savedAt: string; pushed: boolean };
```

The error codes are `BAD_REQUEST` 400, `UNAUTHORIZED` 401, `FORBIDDEN` 403,
`NOT_FOUND` 404, `METHOD_NOT_SUPPORTED` 405, `CONFLICT` 409, `PAYLOAD_TOO_LARGE`
413, `NOT_UTF8` 422, `INTERNAL_SERVER_ERROR` 500 and `PUSH_FAILED` 503.
`NOT_UTF8` comes from reading, saving or moving a page, and from reading a
version. `PUSH_FAILED` also covers
a GitHub that cannot be reached. In a conflict, `base` is "" when the server does
not know the blob the edit began from. `/api/tree` lists parents before children
and siblings in display order. `draftId` is made by the browser: at most 64
letters, digits and hyphens.

`markdownPath` is relative to the page, such as `_files/a.png`. An upload is
committed with the next save of its page, not on its own; until then it is
served from the server's disk to the person who uploaded it and included in the
draft branch. Only uploads the Markdown refers to are committed. Discarding a
draft deletes its uploads; other unused ones go after 30 days.

Images for a page that does not exist yet are uploaded with its `draftId` and
served from `/files/_drafts/<draftId>/<name>`. Creating the page with that
`draftId` moves them to its `_files/`.

`repoUrl` is the docs repository's `https` address on GitHub, or null for any
other remote. The `markdown` of a new page is the whole file; its front matter
title equals `title`. In a move, `order` is the zero-based position among the
new siblings, not counting the moved page: the server renumbers the siblings'
front matter as needed in the same commit. Without `order`, the page keeps the
number it has.

A title change on save renames nothing: slugs change only through a move.

## Identity and safety

- Behind Tailscale Serve (`WIKI_IDENTITY=tailscale`) the person comes from the
  `Tailscale-User-Login` and `Tailscale-User-Name` headers. A request without
  them gets 401. On a computer (`WIKI_IDENTITY=local`, the default) it is Git's
  `user.name` and `user.email`.
- Deployed, the server listens only on a Unix socket that Tailscale Serve alone
  can reach. A loopback port would not do: with userspace networking, Tailscale
  passes a peer's connection to any port on to loopback, where the peer could
  set those headers itself. Serve calls a socket `localhost`, so there the real
  host comes from its `X-Forwarded-Host`.
- Only the hub on the same tailnet may show the wiki in a frame.
- Writes need the header `X-Wiki: 1` and, when sent, an `Origin` matching
  `Host`. The `Host` must be loopback or `*.ts.net`.
- Page HTML is sanitised in the browser. Attachments are served with
  `nosniff` and a sandboxing `Content-Security-Policy`; types other than
  images and PDF download. The type comes from the file's bytes, not its name.
  A PDF has a policy without `sandbox`, because browsers do not open a
  sandboxed PDF.
- Every path from a request is checked against the slug rule before it touches
  disk or Git. Git runs without a shell.
- The server marks the clone it made and refuses to start on any other
  repository, because saving resets the working tree. It also refuses a clone of
  another remote than `WIKI_DOCS_REMOTE`. One server uses a clone at a time, held
  by a lock file beside it.
- Locks and unfinished files of a killed Git are removed at startup and before
  each fetch. Git flushes new objects and refs to disk, so a host crash does not
  leave them empty.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `WIKI_DOCS_DIR` | `../cursedwolf-docs-clone` | the server's own clone |
| `WIKI_DOCS_REMOTE` | required when the clone is missing | clone and push URL |
| `WIKI_BIND` | `127.0.0.1:8080` | a loopback address, where port 0 picks a free one and logs it, or `unix:` and a socket path (not on Windows) |
| `WIKI_IDENTITY` | `local` | `local` or `tailscale` |
