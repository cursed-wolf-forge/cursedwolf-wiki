import { isDefinedError, safe } from '@orpc/client';
import type { QueryClient } from '@tanstack/react-query';
import type { Draft, Page } from '../../contract/contract.ts';
import { api, isUnreachable, orpc } from '../../lib/api.ts';
import { pageOptions } from '../../lib/queries.ts';
import { chooseDraft } from './choose-draft.ts';
import { type EditTarget, toTargetKey } from './edit-target.ts';
import { EditingSession } from './editing-session.ts';
import { setTitle } from './front-matter.ts';
import { type LocalDraft, localDrafts } from './local-drafts.ts';
import { createSessionApi } from './session-api.ts';

export type OpenedSession = {
  session: EditingSession;
  /** When the draft being continued was typed, or null when the page opened as saved. */
  continuedFrom: string | null;
  /** A different draft that was typed elsewhere. It is kept until the person deletes it. */
  other: { markdown: string; savedAt: string } | null;
};

const closing = new Map<string, Promise<void>>();

/** Opens a page or a new page for editing, picking up its draft if there is one. */
export async function openEditingSession(
  queryClient: QueryClient,
  target: EditTarget,
  fresh: { title: string } | null = null,
): Promise<OpenedSession> {
  const key = toTargetKey(target);
  await closing.get(key);
  const page = target.kind === 'page' ? await loadPage(queryClient, target.path) : null;
  const server =
    page?.draft ?? (target.kind === 'new' && !fresh ? await loadNewDraft(target) : null);
  const chosen = chooseDraft(await localDrafts.load(key), server);
  const draft = chosen?.chosen.draft ?? null;
  const saved = page?.markdown ?? setTitle('', '');

  const sessionApi = createSessionApi(api);
  const session = new EditingSession({
    target: target.kind === 'new' ? { ...target, parent: draft?.parent ?? target.parent } : target,
    markdown: draft?.markdown ?? (fresh?.title ? setTitle(saved, fresh.title) : saved),
    base: { markdown: saved, blob: draft?.baseBlob ?? page?.blob ?? null },
    api: {
      ...sessionApi,
      save: async (...text) => {
        const reply = await sessionApi.save(...text);
        if (reply.ok) queryClient.setQueryData(pageOptions(reply.page.path).queryKey, reply.page);
        return reply;
      },
    },
    drafts: localDrafts,
    serverDraft: toServerDraft(chosen?.chosen ?? null),
  });

  const otherKey = `other:${key}`;
  if (chosen?.other) await localDrafts.save(otherKey, toLocalDraft(chosen.other));
  const other = await localDrafts.load(otherKey);
  return {
    session,
    continuedFrom: draft !== null && draft.markdown !== saved ? draft.savedAt : null,
    other: other?.markdown === session.getState().markdown ? null : other,
  };
}

/** Closes the editor's session. Opening the same page again waits until its drafts are safe. */
export function closeEditingSession(
  queryClient: QueryClient,
  session: EditingSession,
): Promise<void> {
  const key = toTargetKey(session.getState().target);
  const closed = session.close();
  closing.set(key, closed);
  return closed.finally(() => {
    if (closing.get(key) === closed) closing.delete(key);
    void queryClient.invalidateQueries({ queryKey: orpc.draft.key() });
  });
}

export function deleteOtherDraft(target: EditTarget): Promise<void> {
  return localDrafts.remove(`other:${toTargetKey(target)}`);
}

export function saveOtherDraft(target: EditTarget, markdown: string): Promise<void> {
  return localDrafts.save(
    `other:${toTargetKey(target)}`,
    toLocalDraft({ markdown, baseBlob: null, parent: null, savedAt: new Date().toISOString() }),
  );
}

/** A fresh page if the wiki answers, and the last copy this tab saw if it does not. */
async function loadPage(queryClient: QueryClient, path: string): Promise<Page> {
  const options = pageOptions(path);
  try {
    return await queryClient.fetchQuery(options);
  } catch (error) {
    const cached = queryClient.getQueryData(options.queryKey);
    if (cached === undefined) throw error;
    return cached;
  }
}

async function loadNewDraft({ draftId }: { draftId: string }): Promise<Draft | null> {
  const [error, draft] = await safe(api.draft.get({ draftId }));
  if (!error) return draft;
  if (isUnreachable(error) || (isDefinedError(error) && error.code === 'NOT_FOUND')) return null;
  throw error;
}

function toServerDraft(chosen: NonNullable<ReturnType<typeof chooseDraft>>['chosen'] | null) {
  if (chosen === null) return null;
  const { draft } = chosen;
  if (chosen.from === 'server') return { markdown: draft.markdown, savedAt: draft.savedAt };
  const { serverSavedAt, synced } = chosen.draft;
  return serverSavedAt === null
    ? null
    : { markdown: synced ? draft.markdown : null, savedAt: serverSavedAt };
}

function toLocalDraft(
  draft: Pick<LocalDraft, 'markdown' | 'baseBlob' | 'parent' | 'savedAt'>,
): LocalDraft {
  const { markdown, baseBlob, parent, savedAt } = draft;
  return { title: '', markdown, baseBlob, parent, savedAt, serverSavedAt: null, synced: false };
}
