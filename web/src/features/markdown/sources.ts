import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';

const LINE_MARKED = new Set([
  'paragraph',
  'heading',
  'listItem',
  'code',
  'table',
  'tableRow',
  'thematicBreak',
]);

/** Records where blocks and task boxes sit in the source, for scroll sync and clickable tasks. */
export function markSources(root: Root, markdown: string): void {
  visit(root, (node) => {
    const start = node.position?.start;
    if (start?.offset === undefined || !LINE_MARKED.has(node.type)) return;
    const properties: Record<string, number> = { dataLine: start.line };
    if (node.type === 'listItem' && typeof node.checked === 'boolean') {
      const box = /^(?:[-*+]|\d+[.)])\s+\[(?=[ xX]\])/.exec(markdown.slice(start.offset));
      if (box !== null) properties.dataTask = start.offset + box[0].length;
    }
    Object.assign(node, { data: { hProperties: properties } });
  });
}

/** Flips the one character inside a task box. Null when the source no longer has a box there. */
export function toggleTask(markdown: string, offset: number): string | null {
  if (!/^\[[ xX]\]$/.test(markdown.slice(offset - 1, offset + 2))) return null;
  const next = markdown[offset] === ' ' ? 'x' : ' ';
  return markdown.slice(0, offset) + next + markdown.slice(offset + 1);
}
