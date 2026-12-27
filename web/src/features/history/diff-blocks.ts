import { diffArrays } from 'diff';
import { parseMarkdown } from '../markdown/parse-markdown.ts';

export type DiffBlock = { kind: 'same' | 'added' | 'removed'; markdown: string };

/** What changed between two versions, as whole blocks that can each be drawn on their own. */
export function diffBlocks(before: string, after: string): DiffBlock[] {
  return diffArrays(toBlocks(before), toBlocks(after)).map(({ value, added, removed }) => ({
    kind: added ? 'added' : removed ? 'removed' : 'same',
    markdown: value.join('\n\n'),
  }));
}

function toBlocks(markdown: string): string[] {
  const nodes = parseMarkdown(markdown).children.filter((node) => node.type !== 'yaml');
  const blocks: string[] = [];
  let depth = 0;
  for (const node of nodes) {
    const text = markdown.slice(node.position?.start.offset, node.position?.end.offset);
    // The two tags of a <details> are separate nodes, but only draw correctly together.
    if (depth > 0) blocks[blocks.length - 1] += `\n\n${text}`;
    else blocks.push(text);
    if (node.type === 'html') {
      depth +=
        (text.match(/<details[\s>]/gi)?.length ?? 0) - (text.match(/<\/details>/gi)?.length ?? 0);
      depth = Math.max(0, depth);
    }
  }
  return blocks;
}
