import { isDefinedError, ORPCError, safe } from '@orpc/client';
import type { Page } from '../../contract/contract.ts';
import { isUnreachable } from '../../lib/api.ts';
import type { ApiClient } from '../../lib/create-api-client.ts';
import { type EditTarget, toDraftQuery } from './edit-target.ts';
import { readTitle } from './front-matter.ts';

const DRAFT_TIMEOUT = 20_000;
const SAVE_TIMEOUT = 60_000;

export type ConflictPage = Pick<Page, 'markdown' | 'blob' | 'updatedAt' | 'updatedBy'>;

export type SaveFailure = { reason: 'unreachable' | 'rejected'; message: string };

export type SaveReply =
  | { ok: true; page: Page; merged: boolean }
  | { ok: false; reason: 'conflict'; current: ConflictPage }
  | ({ ok: false } & SaveFailure);

export type SessionApi = {
  save: (
    target: EditTarget,
    text: { markdown: string; baseBlob: string | null; message: string | undefined },
  ) => Promise<SaveReply>;
  saveDraft: (
    target: EditTarget,
    text: { markdown: string; baseBlob: string | null },
  ) => Promise<{ ok: true; savedAt: string } | { ok: false }>;
  /** Resolves either way: a draft that could not be removed is offered again on the next visit. */
  discardDraft: (target: EditTarget) => Promise<void>;
};

export function createSessionApi(api: ApiClient): SessionApi {
  return {
    save: async (target, { markdown, baseBlob, message }) => {
      const signal = AbortSignal.timeout(SAVE_TIMEOUT);
      if (target.kind === 'new') {
        const { parent, draftId } = target;
        const title = readTitle(markdown) ?? '';
        const [error, page] = await safe(
          api.page.create({ parent, title, markdown, draftId }, { signal }),
        );
        return error ? toFailure(error) : { ok: true, page, merged: false };
      }
      if (baseBlob === null) throw new Error(`No base version for ${target.path}`);
      const [error, reply] = await safe(
        api.page.save(
          {
            query: { path: target.path },
            body: { markdown, baseBlob, ...(message && { message }) },
          },
          { signal },
        ),
      );
      if (!error) return { ok: true, ...reply };
      return isDefinedError(error) && error.code === 'CONFLICT'
        ? { ok: false, reason: 'conflict', current: error.data.current }
        : toFailure(error);
    },
    saveDraft: async (target, { markdown, baseBlob }) => {
      const [error, reply] = await safe(
        api.draft.save(
          {
            query: toDraftQuery(target),
            body: {
              markdown,
              ...(baseBlob !== null && { baseBlob }),
              ...(target.kind === 'new' && { parent: target.parent }),
            },
          },
          { signal: AbortSignal.timeout(DRAFT_TIMEOUT) },
        ),
      );
      return error ? { ok: false } : { ok: true, savedAt: reply.savedAt };
    },
    discardDraft: async (target) => {
      await safe(
        api.draft.discard(
          { query: toDraftQuery(target) },
          { signal: AbortSignal.timeout(DRAFT_TIMEOUT) },
        ),
      );
    },
  };
}

function toFailure(error: Error): { ok: false } & SaveFailure {
  if (isUnreachable(error)) return { ok: false, reason: 'unreachable', message: '' };
  const code = error instanceof ORPCError && error.defined ? error.code : null;
  switch (code) {
    case 'PUSH_FAILED':
      return { ok: false, reason: 'rejected', message: 'The wiki could not reach GitHub.' };
    case 'PAYLOAD_TOO_LARGE':
      return { ok: false, reason: 'rejected', message: 'The page is longer than 5 MB.' };
    case 'NOT_FOUND':
      return {
        ok: false,
        reason: 'rejected',
        message: 'This page, or the page it belongs to, was moved or deleted.',
      };
    default:
      return { ok: false, reason: 'rejected', message: toSentence(error.message) };
  }
}

function toSentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}
