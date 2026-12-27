import type { Root } from 'hast';
import { use, useMemo } from 'react';
import type rehypeRaw from 'rehype-raw';
import { hasHtml, parseMarkdown } from './parse-markdown.ts';
import { toHtmlTree } from './to-html-tree.ts';

let html: Promise<typeof rehypeRaw> | null = null;

/** Loads the HTML parser, which only pages with raw HTML need. */
export function loadHtmlSupport(): Promise<typeof rehypeRaw> {
  html ??= import('rehype-raw').then((module) => module.default);
  return html;
}

export function useHtmlTree(markdown: string): Root {
  const root = useMemo(() => parseMarkdown(markdown), [markdown]);
  const support = hasHtml(root) ? use(loadHtmlSupport()) : null;
  return useMemo(() => toHtmlTree(root, markdown, support), [root, markdown, support]);
}
