/** A line of the page's file, and how far from the top of the window its block starts. */
export type Place = { line: number; top: number | null };

export const START: Place = { line: 1, top: null };

/** The height of the bar over the text while reading, and with the toolbar while editing. */
const READING_BAR = 64;

let remembered: (Place & { path: string }) | null = null;

/** Keeps the place, so the editor opens where reading stopped and the other way round. */
export function rememberPlace(path: string, place = readPlace()): void {
  remembered = { path, ...place };
}

/** The remembered place, once. */
export function takePlace(path: string): Place {
  const place = remembered;
  remembered = null;
  return place?.path === path ? { line: place.line, top: place.top } : START;
}

/** Leaves the scroll position alone unless the page was just being edited. */
export function restorePlace(path: string): void {
  if (remembered?.path !== path) return;
  const place = takePlace(path);
  if (place.line <= 1) {
    window.scrollTo(0, 0);
    return;
  }
  const block = listLines().findLast(({ line }) => line <= place.line)?.element;
  if (block !== undefined) scrollToPlace(block, place.top, READING_BAR + 16);
}

/** The first block that is not hidden above `bar`, or null at the top of the page. */
export function findTopBlock<Block extends Element>(blocks: Block[], bar: number): Block | null {
  if (window.scrollY < 80) return null;
  return blocks.find((block) => block.getBoundingClientRect().bottom > bar + 8) ?? null;
}

/** Puts a block back at `top`, or below the bars when that is not known. */
export function scrollToPlace(block: Element, top: number | null, bar: number): void {
  const box = block.getBoundingClientRect();
  // The block may be shorter here, and some of it should show.
  const wanted = top === null ? bar : Math.max(top, bar - Math.max(0, box.height - 24));
  window.scrollBy(0, box.top - wanted);
}

function readPlace(): Place {
  const lines = listLines();
  const block = findTopBlock(
    lines.map(({ element }) => element),
    READING_BAR,
  );
  const line = lines.find(({ element }) => element === block)?.line;
  return block === null || line === undefined
    ? START
    : { line, top: block.getBoundingClientRect().top };
}

function listLines(): { element: Element; line: number }[] {
  return [...document.querySelectorAll<HTMLElement>('#content [data-line]')].map((element) => ({
    element,
    line: Number(element.dataset.line),
  }));
}
