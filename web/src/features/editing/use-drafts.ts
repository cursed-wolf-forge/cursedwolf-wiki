import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Draft } from '../../contract/contract.ts';
import { orpc } from '../../lib/api.ts';
import { chooseDraft } from './choose-draft.ts';
import { listLocalDrafts, subscribeToLocalDrafts } from './local-drafts.ts';

const localDraftsOptions = queryOptions({
  queryKey: ['local-drafts'],
  queryFn: listLocalDrafts,
  staleTime: Number.POSITIVE_INFINITY,
});

type Drafts = {
  paths: Set<string>;
  newPages: { draftId: string; title: string; savedAt: string }[];
};

/** Every page with unsaved changes, from this device and from the server. */
export function useDrafts(): Drafts {
  const local = useLocalDrafts().data ?? [];
  const server = useQuery(orpc.draft.list.queryOptions({ staleTime: 20_000 })).data?.drafts ?? [];
  const paths = new Set(server.flatMap((draft) => draft.path ?? []));
  const newPages = new Map<string, Drafts['newPages'][number]>();
  for (const { draftId, title, savedAt } of server) {
    if (draftId !== undefined) newPages.set(draftId, { draftId, title, savedAt });
  }
  for (const { key, draft } of local) {
    if (key.startsWith('page:')) paths.add(key.slice('page:'.length));
    if (!key.startsWith('new:')) continue;
    const draftId = key.slice('new:'.length);
    newPages.set(draftId, { draftId, title: draft.title, savedAt: draft.savedAt });
  }
  return {
    paths,
    newPages: [...newPages.values()].toSorted((a, b) => a.savedAt.localeCompare(b.savedAt)),
  };
}

/** The draft waiting on a page, wherever its latest text is. */
export function usePageDraft(path: string, server: Draft | null): { savedAt: string } | null {
  const local = useLocalDrafts().data?.find((item) => item.key === `page:${path}`)?.draft ?? null;
  return chooseDraft(local, server)?.chosen.draft ?? null;
}

function useLocalDrafts() {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      subscribeToLocalDrafts(
        () => void queryClient.invalidateQueries({ queryKey: localDraftsOptions.queryKey }),
      ),
    [queryClient],
  );
  return useQuery(localDraftsOptions);
}
