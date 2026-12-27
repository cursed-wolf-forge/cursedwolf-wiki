import { queryOptions, useQuery } from '@tanstack/react-query';
import type { Page } from '../contract/contract.ts';
import { isUnreachable, orpc } from './api.ts';

const RECOVERY_INTERVAL = 10_000;

const treeOptions = () =>
  orpc.tree.get.queryOptions({
    staleTime: 20_000,
    refetchInterval: ({ state }) => (isUnreachable(state.error) ? RECOVERY_INTERVAL : 60_000),
  });

export function pageOptions(path: string) {
  return orpc.page.get.queryOptions({
    input: { path },
    staleTime: 15_000,
    gcTime: Number.POSITIVE_INFINITY,
  });
}

export function useTree() {
  return useQuery(treeOptions());
}

/** Every page's text. It is fetched again only when the docs repository has moved on. */
export function useSearchIndex() {
  const head = useTree().data?.head;
  return useQuery(
    queryOptions({
      ...orpc.search.index.queryOptions({ staleTime: Number.POSITIVE_INFINITY }),
      queryKey: [...orpc.search.index.key(), head],
      enabled: head !== undefined,
      placeholderData: (previous) => previous,
    }),
  );
}

export type ReadablePage = Omit<Page, 'blob' | 'draft'>;

/** The page, or its text from the search index while the page itself is still on its way. */
export function useReadablePage(path: string) {
  const listed = useTree().data?.pages.find((page) => page.path === path);
  const indexed = useSearchIndex().data?.pages.find((page) => page.path === path);
  const copy =
    listed !== undefined && indexed !== undefined ? { ...listed, ...indexed } : undefined;
  const query = useQuery({
    ...pageOptions(path),
    // Clears the notice over the copy on screen once the wiki is back.
    refetchInterval: ({ state }) =>
      isUnreachable(state.error) && (state.data ?? copy) !== undefined ? RECOVERY_INTERVAL : false,
  });
  const page: ReadablePage | undefined = query.data ?? copy;
  return { page, draft: query.data?.draft ?? null, error: query.error, refetch: query.refetch };
}
