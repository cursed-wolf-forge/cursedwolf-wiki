import { request } from 'node:http';
import { expect, test, vi } from 'vitest';
import { createApiClient } from '../src/lib/create-api-client.ts';
import { startWiki } from './start-wiki.ts';

test('reads: me, tree, page, search index, history, version and health', async () => {
  await using wiki = await startWiki({
    'README.md': toPage('Home', 'Welcome'),
    'garden/README.md': toPage('Garden', 'Tomatoes'),
  });
  const { api } = wiki;

  expect(await api.me.get()).toMatchObject({ email: 'robin@example.com', repoUrl: null });
  const tree = await api.tree.get();
  expect(tree.pages.map((page) => page.path)).toEqual(['', 'garden']);
  expect(await api.page.get({ path: '' })).toMatchObject({ title: 'Home', draft: null });
  expect((await api.search.index()).pages).toHaveLength(2);
  const { versions } = await api.history.list({ path: 'garden' });
  expect(versions).toHaveLength(1);
  const sha = versions[0]?.sha ?? '';
  expect(await api.history.version({ path: 'garden', sha })).toMatchObject({
    markdown: toPage('Garden', 'Tomatoes'),
  });
  expect(await api.health.get()).toMatchObject({ ok: true, head: tree.head });
});

test('a file that is not UTF-8 is refused with its own error', async () => {
  await using wiki = await startWiki({
    'README.md': toPage('Home', 'Welcome'),
    'old/README.md': new Uint8Array([0x63, 0x61, 0x66, 0xe9]),
  });
  const { api } = wiki;

  const refused = { defined: true, code: 'NOT_UTF8', status: 422 };
  await expect(api.page.get({ path: 'old' })).rejects.toMatchObject(refused);
  const { versions } = await api.history.list({ path: 'old' });
  const sha = versions[0]?.sha ?? '';
  await expect(api.history.version({ path: 'old', sha })).rejects.toMatchObject(refused);
});

test('a page is created, saved, moved and removed', async () => {
  await using wiki = await startWiki({
    'README.md': toPage('Home', 'Welcome'),
    'garden/README.md': toPage('Garden', 'Tomatoes'),
  });
  const { api } = wiki;

  const created = await api.page.create({
    parent: '',
    title: 'Herbs',
    markdown: toPage('Herbs', 'Basil'),
  });
  expect(created.path).toBe('herbs');
  const saved = await api.page.save({
    query: { path: 'herbs' },
    body: { markdown: toPage('Herbs', 'Mint'), baseBlob: created.blob, message: 'Swap herbs' },
  });
  expect(saved).toMatchObject({ merged: false, page: { markdown: toPage('Herbs', 'Mint') } });
  const { versions } = await api.history.list({ path: 'herbs' });
  expect(versions[0]?.message).toBe('Swap herbs');

  const moved = await api.page.move({
    query: { path: 'herbs' },
    body: { parent: 'garden', order: 0 },
  });
  expect(moved.page.path).toBe('garden/herbs');
  expect(await api.page.remove({ query: { path: 'garden' } })).toEqual({ deleted: 2 });
});

test('drafts of a page and of a new page are kept, listed and discarded', async () => {
  await using wiki = await startWiki({ 'README.md': toPage('Home', 'Welcome') });
  const { api } = wiki;
  const { blob } = await api.page.get({ path: '' });

  await api.draft.save({
    query: { path: '' },
    body: { markdown: toPage('Home', 'Half done'), baseBlob: blob },
  });
  await api.draft.save({
    query: { draftId: 'draft-1' },
    body: { markdown: toPage('Seeds', 'Beans'), parent: '' },
  });
  expect((await api.page.get({ path: '' })).draft?.markdown).toBe(toPage('Home', 'Half done'));
  expect(await api.draft.get({ draftId: 'draft-1' })).toMatchObject({ parent: '' });
  expect((await api.draft.list()).drafts.map((draft) => draft.title).toSorted()).toEqual([
    'Home',
    'Seeds',
  ]);

  await api.draft.discard({ query: { path: '' } });
  await api.draft.discard({ query: { draftId: 'draft-1' } });
  expect(await api.draft.list()).toEqual({ drafts: [] });
});

test('uploads to a page and to a new page are served', async () => {
  await using wiki = await startWiki({ 'README.md': toPage('Home', 'Welcome') });
  const body = new Blob([Buffer.from('R0lGODlhAQABAAAAACwAAAAAAQABAAA=', 'base64')], {
    type: 'image/gif',
  });

  const onPage = await wiki.api.file.upload({ query: { path: '', name: 'dot.gif' }, body });
  const onDraft = await wiki.api.file.upload({
    query: { draftId: 'draft-1', name: 'dot.gif' },
    body,
  });
  expect(onPage.markdownPath).toBe('_files/dot.gif');
  for (const { url } of [onPage, onDraft]) {
    const reply = await fetch(new URL(url, wiki.url));
    expect(reply.headers.get('content-type')).toBe('image/gif');
  }
});

test('edits to other lines merge, and edits to the same line conflict', async () => {
  await using wiki = await startWiki({
    'README.md': toPage('Home', 'One\n\nTwo\n\nThree'),
  });
  const { blob } = await wiki.api.page.get({ path: '' });
  wiki.commitOutside('README.md', toPage('Home', 'One theirs\n\nTwo\n\nThree'));

  const merged = await wiki.api.page.save({
    query: { path: '' },
    body: { markdown: toPage('Home', 'One\n\nTwo\n\nThree mine'), baseBlob: blob },
  });
  expect(merged).toMatchObject({
    merged: true,
    page: { markdown: toPage('Home', 'One theirs\n\nTwo\n\nThree mine') },
  });
  await expect(
    wiki.api.page.save({
      query: { path: '' },
      body: { markdown: toPage('Home', 'One mine\n\nTwo\n\nThree'), baseBlob: blob },
    }),
  ).rejects.toMatchObject({
    defined: true,
    code: 'CONFLICT',
    data: { base: toPage('Home', 'One\n\nTwo\n\nThree'), current: { blob: merged.page.blob } },
  });
  await expect(
    wiki.api.page.save({
      query: { path: '' },
      body: { markdown: toPage('Home', 'Mine'), baseBlob: '0'.repeat(40) },
    }),
  ).rejects.toMatchObject({ defined: true, code: 'CONFLICT', data: { base: '' } });
});

test('refusals arrive as the errors the contract names', async () => {
  await using wiki = await startWiki({ 'README.md': toPage('Home', 'Welcome') });
  const { api } = wiki;
  const { blob } = await api.page.get({ path: '' });

  await expect(api.page.get({ path: 'nowhere' })).rejects.toMatchObject({
    defined: true,
    code: 'NOT_FOUND',
  });
  await expect(api.page.get({ path: '../secrets' })).rejects.toMatchObject({
    defined: true,
    code: 'BAD_REQUEST',
  });
  await expect(
    api.page.save({
      query: { path: '' },
      body: { markdown: 'a'.repeat(6 * 1024 * 1024), baseBlob: blob },
    }),
  ).rejects.toMatchObject({ defined: true, code: 'PAYLOAD_TOO_LARGE' });
  await expect(
    api.file.upload({
      query: { path: '', name: 'large.png' },
      body: new Blob([new Uint8Array(21 * 1024 * 1024)]),
    }),
  ).rejects.toMatchObject({ defined: true, code: 'PAYLOAD_TOO_LARGE' });
});

test('a write without the wiki header is refused', async () => {
  await using wiki = await startWiki({ 'README.md': toPage('Home', 'Welcome') });
  const send = fetch;
  vi.stubGlobal('fetch', (input: Request, init?: RequestInit) => {
    const bare = new Request(input, init);
    bare.headers.delete('X-Wiki');
    return send(bare);
  });
  const api = createApiClient(`${wiki.url}/api`);
  vi.unstubAllGlobals();

  await expect(api.page.remove({ query: { path: '' } })).rejects.toMatchObject({
    defined: true,
    code: 'FORBIDDEN',
  });
});

test('a request for another host is refused', async () => {
  await using wiki = await startWiki({ 'README.md': toPage('Home', 'Welcome') });
  const status = await new Promise((resolve, reject) => {
    request(`${wiki.url}/api/tree`, { headers: { Host: 'evil.example' } }, (reply) => {
      reply.resume();
      resolve(reply.statusCode);
    })
      .on('error', reject)
      .end();
  });
  expect(status).toBe(403);
});

test('a request that did not come through Tailscale is refused', async () => {
  await using wiki = await startWiki({ 'README.md': toPage('Home', 'Welcome') }, 'tailscale');
  await expect(wiki.api.me.get()).rejects.toMatchObject({ defined: true, code: 'UNAUTHORIZED' });
});

test('a save that cannot reach the shared repository fails and changes nothing', async () => {
  await using wiki = await startWiki({ 'README.md': toPage('Home', 'Welcome') });
  const { blob } = await wiki.api.page.get({ path: '' });
  wiki.removeRemote();

  await expect(
    wiki.api.page.save({
      query: { path: '' },
      body: { markdown: toPage('Home', 'Changed'), baseBlob: blob },
    }),
  ).rejects.toMatchObject({ defined: true, code: 'PUSH_FAILED' });
  expect(await wiki.api.page.get({ path: '' })).toMatchObject({ blob });
});

function toPage(title: string, body: string): string {
  return `---\ntitle: ${title}\n---\n\n${body}\n`;
}
