import { useCallback } from 'react';
import { toMarkdownLink } from '../../lib/page-links.ts';
import { useTree } from '../../lib/queries.ts';

export type FoundPage = { title: string; markdownPath: string };

/** Finds pages by title for a link box, closest match first. */
export function usePageSearch(fromPath: string): (query: string) => FoundPage[] {
  const pages = useTree().data?.pages;
  return useCallback(
    (query) => {
      const words = query.trim().toLowerCase();
      return (pages ?? [])
        .map((page) => ({ page, at: page.title.toLowerCase().indexOf(words) }))
        .filter(({ page, at }) => at !== -1 && page.path !== fromPath)
        .toSorted((a, b) => a.at - b.at || a.page.title.length - b.page.title.length)
        .slice(0, 8)
        .map(({ page }) => ({
          title: page.title,
          markdownPath: toMarkdownLink(fromPath, page.path),
        }));
    },
    [pages, fromPath],
  );
}
