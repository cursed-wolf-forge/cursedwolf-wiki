import type { Root } from 'mdast';
import type { Handle } from 'mdast-util-to-markdown';

import { $remark } from '@milkdown/kit/utils';

import type { Alert, Details, HtmlBlock, HtmlBreak } from './group-wiki-blocks.ts';

import { groupWikiBlocks } from './group-wiki-blocks.ts';

/** Reads and writes the wiki's own block syntax. */
export const remarkWiki = $remark(
  'remarkWiki',
  () =>
    function () {
      const data = this.data() as { toMarkdownExtensions?: unknown[] };
      data.toMarkdownExtensions ??= [];
      data.toMarkdownExtensions.push({
        handlers: {
          wikiAlert: writeAlert,
          wikiDetails: writeDetails,
          wikiHtml: (node: HtmlBlock) => node.value,
          wikiBreak: (node: HtmlBreak) => node.value,
          break: writeBreak,
        },
      });
      return (tree: Root, file: { value: unknown }) => groupWikiBlocks(tree, String(file.value));
    },
);

const writeAlert: Handle = (node: Alert, _parent, state, info) => {
  const exit = state.enter('blockquote');
  const tracker = state.createTracker(info);
  tracker.move('> ');
  tracker.shift(2);
  const marker = `[!${node.kind.toUpperCase()}]`;
  const body = state.containerFlow(node as never, tracker.current());
  const separator = node.gap || !canFollowMarker(node) ? '\n\n' : '\n';
  const value = body === '' ? marker : marker + separator + body;
  exit();
  return state.indentLines(value, (line, _index, blank) => `>${blank ? '' : ' '}${line}`);
};

/** Whether the first block still reads as itself on the line after `[!NOTE]`. */
function canFollowMarker({ children: [first] }: Alert): boolean {
  switch (first?.type) {
    case 'paragraph':
    case 'heading':
    case 'code':
    case 'blockquote':
    case 'wikiAlert':
      return true;
    case 'list':
      return (!first.ordered || first.start === 1) && first.children[0]?.children.length !== 0;
    default:
      return false;
  }
}

const writeDetails: Handle = (node: Details, _parent, state, info) => {
  const tracker = state.createTracker(info);
  const opening = tracker.move(`${node.before}${node.summary}${node.after}\n\n`);
  const body = tracker.move(state.containerFlow(node as never, tracker.current()));
  return `${opening}${body}${body === '' ? '' : '\n\n'}</details>`;
};

/** A table row is one line, so a line break in a cell can only be `<br>`. */
const writeBreak: Handle = (_node, _parent, state) =>
  state.stack.includes('tableCell') ? '<br>' : '\\\n';
