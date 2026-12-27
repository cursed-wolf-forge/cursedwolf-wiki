import type { Root, RootContent } from 'mdast';
import MiniSearch from 'minisearch';
import type { SearchPage } from '../../contract/contract.ts';
import { parseMarkdown } from '../markdown/parse-markdown.ts';

export type SearchResult = { path: string; title: string; snippet: string };

type Entry = { path: string; title: string; headings: string; body: string };

/** Ranks exact titles first, then titles that start with the words, then headings, then text. */
export function buildSearch(pages: SearchPage[]): (query: string) => SearchResult[] {
  const entries = new Map(pages.map((page) => [page.path, toEntry(page)]));
  const index = new MiniSearch<Entry>({
    idField: 'path',
    fields: ['title', 'headings', 'body'],
    searchOptions: {
      boost: { title: 12, headings: 3 },
      prefix: true,
      fuzzy: (term) => (term.length > 4 ? 0.2 : false),
      combineWith: 'AND',
    },
  });
  index.addAll([...entries.values()]);

  return (query) => {
    const words = query.trim().toLowerCase();
    if (words === '') return [];
    return index
      .search(words)
      .flatMap((hit) => entries.get(String(hit.id)) ?? [])
      .map((entry, position) => ({ entry, position, tier: toTier(entry.title, words) }))
      .toSorted((a, b) => a.tier - b.tier || a.position - b.position)
      .slice(0, 30)
      .map(({ entry }) => ({
        path: entry.path,
        title: entry.title,
        snippet: toSnippet(entry.body, words),
      }));
  };
}

function toEntry({ path, title, markdown }: SearchPage): Entry {
  const root = parseMarkdown(markdown);
  const headings = root.children.filter((node) => node.type === 'heading');
  return { path, title, headings: headings.map(toText).join(' '), body: toText(root) };
}

function toText(node: Root | RootContent): string {
  if (node.type === 'yaml') return '';
  if (node.type === 'html') return node.value.replace(/<[^>]*>/g, ' ');
  if ('value' in node) return node.value;
  if (node.type === 'image') return node.alt ?? '';
  if (!('children' in node)) return ' ';
  const isBlock = !['link', 'strong', 'emphasis', 'delete'].includes(node.type);
  return node.children.map(toText).join('') + (isBlock ? ' ' : '');
}

function toTier(title: string, words: string): number {
  const lower = title.toLowerCase();
  if (lower === words) return 0;
  return lower.startsWith(words) ? 1 : 2;
}

function toSnippet(body: string, words: string): string {
  const text = body.replace(/\s+/g, ' ').trim();
  const lower = text.toLowerCase();
  const whole = lower.indexOf(words);
  const first = words.split(/\s+/).map((word) => lower.indexOf(word));
  const at = whole === -1 ? (first.find((position) => position !== -1) ?? 0) : whole;
  const start = at < 40 ? 0 : text.indexOf(' ', at - 40) + 1;
  const end = start + 160;
  return `${start > 0 ? '… ' : ''}${text.slice(start, end)}${end < text.length ? ' …' : ''}`;
}
