import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Page } from '../../contract/contract.ts';
import type { EditTarget } from './edit-target.ts';
import { EditingSession } from './editing-session.ts';
import type { LocalDraft, LocalDrafts } from './local-drafts.ts';
import type { SaveReply, SessionApi } from './session-api.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('drafts', () => {
  test('go to the device after one second and to the server after three', async () => {
    const wiki = openSession('one');
    wiki.session.edit('one two');
    expect(wiki.session.getState().draft).toBe('pending');
    await vi.advanceTimersByTimeAsync(1000);
    expect(wiki.device.get('page:a')?.markdown).toBe('one two');
    expect(wiki.serverDraft()).toBeNull();
    await vi.advanceTimersByTimeAsync(2000);
    expect(wiki.serverDraft()).toBe('one two');
    expect(wiki.session.getState().draft).toBe('server');
    expect(wiki.device.get('page:a')?.synced).toBe(true);
  });

  test('stay on the device and are sent again when the server cannot be reached', async () => {
    const wiki = openSession('one');
    wiki.offline = true;
    wiki.session.edit('two');
    await vi.advanceTimersByTimeAsync(3000);
    expect(wiki.session.getState().draft).toBe('device');
    wiki.offline = false;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(wiki.serverDraft()).toBe('two');
  });

  test('typed while offline are sent when the page is opened again', async () => {
    const wiki = openSession('one', { kind: 'page', path: 'a' }, 'two');
    expect(wiki.session.getState().draft).toBe('device');
    await wiki.session.sendDeviceDraft();
    expect(wiki.serverDraft()).toBe('two');
    expect(wiki.session.getState().draft).toBe('server');
  });

  test('are removed when the text returns to the saved version', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    await vi.advanceTimersByTimeAsync(3000);
    wiki.session.edit('one');
    await vi.advanceTimersByTimeAsync(0);
    expect(wiki.session.getState()).toMatchObject({ dirty: false, draft: 'none' });
    expect(wiki.device.size).toBe(0);
    expect(wiki.serverDraft()).toBeNull();
  });

  test('do not come back when one was on its way during a discard', async () => {
    const wiki = openSession('one');
    const arrive = wiki.holdNextDraft();
    wiki.session.edit('two');
    await vi.advanceTimersByTimeAsync(3000);
    const discarded = wiki.session.discard();
    arrive();
    await discarded;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wiki.serverDraft()).toBeNull();
    expect(wiki.device.size).toBe(0);
  });

  test('say so when the device cannot keep them either', async () => {
    const wiki = openSession('one');
    wiki.offline = true;
    wiki.deviceFull = true;
    wiki.session.edit('two');
    await vi.advanceTimersByTimeAsync(3000);
    expect(wiki.session.getState().draft).toBe('lost');
  });
});

describe('saving', () => {
  test('a draft on its way when Save is pressed cannot outlive the save', async () => {
    const wiki = openSession('one');
    const arrive = wiki.holdNextDraft();
    wiki.session.edit('two');
    await vi.advanceTimersByTimeAsync(3000);
    const saved = wiki.session.save();
    await vi.advanceTimersByTimeAsync(0);
    expect(wiki.saves).toHaveLength(0);
    arrive();
    expect(await saved).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wiki.page()).toBe('two');
    expect(wiki.serverDraft()).toBeNull();
    expect(wiki.device.size).toBe(0);
  });

  test('text typed during a save stays, and is saved on top of it', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    const reply = wiki.holdNextSave();
    const saved = wiki.session.save();
    await vi.advanceTimersByTimeAsync(0);
    wiki.session.edit('two three');
    await vi.advanceTimersByTimeAsync(5000);
    expect(wiki.serverDraft()).toBeNull();
    reply();
    await saved;
    expect(wiki.session.getState()).toMatchObject({ markdown: 'two three', dirty: true });
    expect(wiki.device.get('page:a')).toMatchObject({
      markdown: 'two three',
      baseBlob: 'blob:two',
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(wiki.serverDraft()).toBe('two three');
    await wiki.session.save();
    expect(wiki.page()).toBe('two three');
    expect(wiki.device.size).toBe(0);
  });

  test('a merge replaces the text and tells the editor to reload', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    wiki.nextReply = { ok: true, page: toPage('two + theirs'), merged: true };
    await wiki.session.save();
    expect(wiki.session.getState()).toMatchObject({
      markdown: 'two + theirs',
      dirty: false,
      revision: 1,
      save: { kind: 'saved', merged: true },
    });
  });

  test('text typed during a merge keeps the old base, so their lines are not removed', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    wiki.nextReply = { ok: true, page: toPage('two + theirs'), merged: true };
    const reply = wiki.holdNextSave();
    const saved = wiki.session.save();
    await vi.advanceTimersByTimeAsync(0);
    wiki.session.edit('two three');
    reply();
    await saved;
    expect(wiki.session.getState()).toMatchObject({ markdown: 'two three', revision: 0 });
    await wiki.session.save();
    expect(wiki.saves.at(-1)).toMatchObject({ markdown: 'two three', baseBlob: 'blob:one' });
  });

  test('a failed save keeps the text, the draft and the reason', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    wiki.nextReply = { ok: false, reason: 'rejected', message: 'Push failed' };
    expect(await wiki.session.save()).toBe(false);
    expect(wiki.session.getState()).toMatchObject({
      markdown: 'two',
      dirty: true,
      save: { kind: 'failed', message: 'Push failed' },
    });
    expect(wiki.device.get('page:a')?.markdown).toBe('two');
    expect(await wiki.session.save()).toBe(true);
  });

  test('a failed save says where the draft is, and clears once the wiki answers', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    wiki.offline = true;
    wiki.nextReply = { ok: false, reason: 'unreachable', message: '' };
    await wiki.session.save();
    expect(wiki.session.getState()).toMatchObject({ draft: 'device', save: { kind: 'failed' } });
    await vi.advanceTimersByTimeAsync(3000);
    expect(wiki.session.getState().save.kind).toBe('failed');
    wiki.offline = false;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(wiki.session.getState()).toMatchObject({ draft: 'server', save: { kind: 'idle' } });
  });

  test('a failed save clears even when the draft was already on the server', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    await vi.advanceTimersByTimeAsync(3000);
    wiki.nextReply = { ok: false, reason: 'unreachable', message: '' };
    await wiki.session.save();
    expect(wiki.session.getState()).toMatchObject({ draft: 'server', save: { kind: 'failed' } });
    await vi.advanceTimersByTimeAsync(3000);
    expect(wiki.session.getState().save.kind).toBe('idle');
  });

  test('front matter the server adds does not reload the editor or lose typed text', async () => {
    const wiki = openSession('', { kind: 'new', draftId: 'd1', parent: '' });
    wiki.session.edit('---\ntitle: A\n---\n\nOne\n');
    wiki.nextReply = {
      ok: true,
      page: toPage('---\ntitle: A\norder: 2\n---\n\nOne\n'),
      merged: false,
    };
    const reply = wiki.holdNextSave();
    const saved = wiki.session.save();
    await vi.advanceTimersByTimeAsync(0);
    wiki.session.edit('---\ntitle: A\n---\n\nOne two\n');
    reply();
    await saved;
    expect(wiki.session.getState()).toMatchObject({
      markdown: '---\ntitle: A\norder: 2\n---\n\nOne two\n',
      dirty: true,
      revision: 0,
    });
  });

  test('a file renamed by the server is taken over without a notice about a merge', async () => {
    const wiki = openSession('one');
    wiki.session.edit('![](_files/a.png)');
    wiki.nextReply = { ok: true, page: toPage('![](_files/a-2.png)'), merged: true };
    await wiki.session.save();
    expect(wiki.session.getState()).toMatchObject({
      markdown: '![](_files/a-2.png)',
      dirty: false,
      revision: 1,
      save: { kind: 'saved', merged: false },
    });
  });

  test('waits for uploads and never runs twice at once', async () => {
    const wiki = openSession('one');
    wiki.session.edit('two');
    const { promise, resolve } = Promise.withResolvers<void>();
    const upload = wiki.session.trackUpload(promise);
    expect(await wiki.session.save()).toBe(false);
    resolve();
    await upload;
    const saves = await Promise.all([wiki.session.save(), wiki.session.save()]);
    expect(saves).toEqual([true, false]);
    expect(wiki.saves).toHaveLength(1);
  });

  test('a new page becomes an ordinary one, and typing continues in it', async () => {
    const wiki = openSession('', { kind: 'new', draftId: 'd1', parent: 'a' });
    wiki.session.edit('hello');
    await vi.advanceTimersByTimeAsync(1000);
    expect(wiki.device.has('new:d1')).toBe(true);
    const reply = wiki.holdNextSave();
    const saved = wiki.session.save();
    await vi.advanceTimersByTimeAsync(0);
    wiki.session.edit('hello there');
    reply();
    await saved;
    expect(wiki.session.getState().target).toEqual({ kind: 'page', path: 'a' });
    expect([...wiki.device.keys()]).toEqual(['page:a']);
    await wiki.session.save();
    expect(wiki.saves.at(-1)).toMatchObject({ baseBlob: 'blob:hello', markdown: 'hello there' });
  });
});

describe('conflicts', () => {
  test('nothing is written until one side or a result is chosen', async () => {
    const wiki = openSession('one');
    wiki.session.edit('mine');
    wiki.nextReply = toConflict('theirs');
    await wiki.session.save();
    expect(wiki.session.getState()).toMatchObject({ markdown: 'mine', save: { kind: 'conflict' } });
    expect(wiki.device.get('page:a')?.markdown).toBe('mine');
    await wiki.session.resolveConflict('both');
    expect(wiki.saves.at(-1)).toMatchObject({ markdown: 'both', baseBlob: 'blob:theirs' });
    expect(wiki.page()).toBe('both');
  });

  test('keeping theirs drops the draft without a commit', async () => {
    const wiki = openSession('one');
    wiki.session.edit('mine');
    await vi.advanceTimersByTimeAsync(3000);
    wiki.nextReply = toConflict('theirs');
    await wiki.session.save();
    await wiki.session.resolveConflict('theirs');
    expect(wiki.saves).toHaveLength(1);
    expect(wiki.serverDraft()).toBeNull();
    expect(wiki.device.size).toBe(0);
  });

  test('returning to the editor keeps the old base, so the next save asks again', async () => {
    const wiki = openSession('one');
    wiki.session.edit('mine');
    wiki.nextReply = toConflict('theirs');
    await wiki.session.save();
    wiki.session.returnToEditing();
    await wiki.session.save();
    expect(wiki.saves.at(-1)).toMatchObject({ baseBlob: 'blob:one' });
  });
});

/** A session over a small wiki that keeps one page and one draft, as the server does. */
function openSession(text: string, target: EditTarget = { kind: 'page', path: 'a' }, typed = text) {
  const device = new Map<string, LocalDraft>();
  let page = text;
  let serverDraft: string | null = null;
  let draftGate: Promise<void> | null = null;
  let saveGate: Promise<void> | null = null;

  const drafts: LocalDrafts = {
    load: async (key) => device.get(key) ?? null,
    save: async (key, draft) => {
      if (wiki.deviceFull) throw new DOMException('Full', 'QuotaExceededError');
      device.set(key, draft);
    },
    remove: async (key) => void device.delete(key),
  };
  const api: SessionApi = {
    save: async (_target, { markdown, baseBlob }) => {
      wiki.saves.push({ markdown, baseBlob });
      const reply = wiki.nextReply ?? { ok: true, page: toPage(markdown), merged: false };
      wiki.nextReply = null;
      const gate = saveGate;
      saveGate = null;
      await gate;
      if (reply.ok) {
        page = reply.page.markdown;
        serverDraft = null;
      }
      return reply;
    },
    saveDraft: async (_target, { markdown }) => {
      const gate = draftGate;
      draftGate = null;
      await gate;
      if (wiki.offline) return { ok: false };
      serverDraft = markdown;
      return { ok: true, savedAt: new Date().toISOString() };
    },
    discardDraft: async () => {
      serverDraft = null;
    },
  };
  const wiki = {
    session: new EditingSession({
      target,
      markdown: typed,
      base: { markdown: text, blob: target.kind === 'page' ? `blob:${text}` : null },
      api,
      drafts,
      serverDraft: null,
    }),
    device,
    saves: new Array<{ markdown: string; baseBlob: string | null }>(),
    nextReply: null as SaveReply | null,
    offline: false,
    deviceFull: false,
    page: () => page,
    serverDraft: () => serverDraft,
    holdNextDraft: () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      draftGate = promise;
      return resolve;
    },
    holdNextSave: () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      saveGate = promise;
      return resolve;
    },
  };
  return wiki;
}

function toConflict(markdown: string): SaveReply {
  return {
    ok: false,
    reason: 'conflict',
    current: { markdown, blob: `blob:${markdown}`, updatedAt: '', updatedBy: 'Sam' },
  };
}

function toPage(markdown: string): Page {
  return {
    path: 'a',
    title: 'A',
    markdown,
    blob: `blob:${markdown}`,
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'Alex',
    draft: null,
  };
}
