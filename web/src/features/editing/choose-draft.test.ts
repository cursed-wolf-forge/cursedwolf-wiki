import { expect, test } from 'vitest';
import type { Draft } from '../../contract/contract.ts';
import { chooseDraft } from './choose-draft.ts';
import type { LocalDraft } from './local-drafts.ts';

test('typing that has not reached the server beats the older copy it grew from', () => {
  const server = toServerDraft({ savedAt: '2026-01-01T11:00:00Z' });
  const local = toLocalDraft({ serverSavedAt: '2026-01-01T11:00:00Z' });
  expect(chooseDraft(local, server)).toEqual({
    chosen: { from: 'device', draft: local },
    other: null,
  });
});

test('a newer draft from another device beats a copy that was already there', () => {
  const server = toServerDraft({ savedAt: '2026-01-01T11:00:00Z' });
  const local = toLocalDraft({ serverSavedAt: '2026-01-01T10:00:00Z', synced: true });
  expect(chooseDraft(local, server)).toEqual({
    chosen: { from: 'server', draft: server },
    other: null,
  });
});

test('texts typed apart on two devices are both kept', () => {
  const local = toLocalDraft({ savedAt: '2026-01-01T12:00:00Z' });
  const older = toServerDraft({ savedAt: '2026-01-01T11:00:00Z' });
  const newer = toServerDraft({ savedAt: '2026-01-01T13:00:00Z' });
  expect(chooseDraft(local, older)).toEqual({
    chosen: { from: 'device', draft: local },
    other: older,
  });
  expect(chooseDraft(local, newer)).toEqual({
    chosen: { from: 'server', draft: newer },
    other: local,
  });
});

function toLocalDraft(change: Partial<LocalDraft>): LocalDraft {
  return {
    title: 'A',
    markdown: 'device',
    baseBlob: 'a',
    parent: null,
    savedAt: '2026-01-01T12:00:00Z',
    serverSavedAt: null,
    synced: false,
    ...change,
  };
}

function toServerDraft(change: Partial<Draft>): Draft {
  return {
    markdown: 'server',
    baseBlob: 'a',
    parent: null,
    savedAt: '2026-01-01T11:00:00Z',
    pushed: true,
    ...change,
  };
}
