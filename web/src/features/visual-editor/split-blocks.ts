import type { Root } from 'mdast';

import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import { groupWikiBlocks } from './group-wiki-blocks.ts';
import { required } from './required.ts';

export type Block = { type: string; text: string; from: number; to: number };

const parser = unified().use(remarkParse).use(remarkGfm);

/** Splits Markdown into its top-level blocks, in order. */
export function splitBlocks(markdown: string): Block[] {
  return parseWikiMarkdown(markdown).children.map((node) => {
    const { start, end } = required(node.position);
    const nodeStart = required(start.offset);
    const to = required(end.offset);
    const lineStart = markdown.lastIndexOf('\n', nodeStart - 1) + 1;
    const from = markdown.slice(lineStart, nodeStart).trim() ? nodeStart : lineStart;
    return { type: node.type, text: markdown.slice(from, to), from, to };
  });
}

/** Parses Markdown with the wiki's own blocks as nodes. */
export function parseWikiMarkdown(markdown: string): Root {
  const tree = parser.parse(markdown);
  groupWikiBlocks(tree, markdown);
  return tree;
}
