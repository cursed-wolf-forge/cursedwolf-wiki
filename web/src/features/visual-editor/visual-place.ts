import { findTopBlock, type Place, scrollToPlace, START } from '../editing/reading-place.ts';
import { splitBlocks } from './split-blocks.ts';

/** The height of the page's bar and the toolbar, which stay over the text. */
const BARS = 110;

/** The place of the first visible block, as a line of `body`. */
export function readVisualPlace(root: Element, body: string): Place {
  const blocks = listBlocks(root);
  const block = findTopBlock(blocks, BARS);
  if (block === null) return START;
  const line = toBlockLines(body)[blocks.indexOf(block)];
  return line === undefined ? START : { line, top: block.getBoundingClientRect().top };
}

/** Which block of `body` holds a line, or the last one above it. */
export function findBlockIndex(body: string, line: number): number {
  return Math.max(
    0,
    toBlockLines(body).findLastIndex((first) => first <= line),
  );
}

export function scrollToBlock(root: Element, index: number, top: number | null): void {
  const block = listBlocks(root)[index];
  if (block !== undefined) scrollToPlace(block, top, BARS + 8);
}

/** The editor has one element for each block. Its own marks, such as an upload, are not blocks. */
function listBlocks(root: Element): Element[] {
  return [...root.children].filter((child) => !child.matches('.ProseMirror-widget'));
}

function toBlockLines(body: string): number[] {
  return splitBlocks(body).map(({ from }) => body.slice(0, from).split('\n').length);
}
