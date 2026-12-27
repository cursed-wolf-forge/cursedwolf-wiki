import { createStore, del, entries, get, set } from 'idb-keyval';
import * as z from 'zod/mini';

const localDraftSchema = z.object({
  title: z.string(),
  markdown: z.string(),
  baseBlob: z.nullable(z.string()),
  parent: z.nullable(z.string()),
  savedAt: z.string(),
  /** The server's time for the last draft this text continues, or null when it never had one. */
  serverSavedAt: z.nullable(z.string()),
  /** Whether that server draft is this exact text. */
  synced: z.boolean(),
});

export type LocalDraft = z.infer<typeof localDraftSchema>;

export type LocalDrafts = {
  load: (key: string) => Promise<LocalDraft | null>;
  save: (key: string, draft: LocalDraft) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

const store = createStore('wiki-drafts', 'drafts');
const listeners = new Set<() => void>();
let queue: Promise<unknown> = Promise.resolve();

/** Drafts in this browser. Calls run one after another, so a late write never undoes a removal. */
export const localDrafts: LocalDrafts = {
  load: (key) =>
    enqueue(async () => {
      const found = await get<unknown>(key, store);
      return found === undefined ? null : localDraftSchema.parse(found);
    }),
  save: (key, draft) => enqueue(() => set(key, draft, store).then(notify)),
  remove: (key) => enqueue(() => del(key, store).then(notify)),
};

export function listLocalDrafts(): Promise<{ key: string; draft: LocalDraft }[]> {
  return enqueue(async () => {
    const found = await entries<string, unknown>(store);
    return found.map(([key, draft]) => ({ key, draft: localDraftSchema.parse(draft) }));
  });
}

/** Moves drafts along with their pages. */
export async function moveLocalDrafts(fromPath: string, toPath: string): Promise<void> {
  for (const { key, draft } of await listLocalDrafts()) {
    const path = key.startsWith('page:') ? key.slice('page:'.length) : null;
    if (path !== fromPath && !path?.startsWith(`${fromPath}/`)) continue;
    await localDrafts.save(`page:${toPath}${path.slice(fromPath.length)}`, draft);
    await localDrafts.remove(key);
  }
}

export function subscribeToLocalDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function enqueue<Result>(work: () => Promise<Result>): Promise<Result> {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
}

function notify(): void {
  for (const listener of listeners) listener();
}
