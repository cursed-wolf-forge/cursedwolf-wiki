/** `progress` is how far down the page reading was, from 0 to 1. */
type Place = { line: number; progress: number };

let remembered: (Place & { path: string }) | null = null;

/** Keeps the first line in view, so the editor opens where reading stopped and the other way round. */
export function rememberPlace(path: string, line = readTopLine()): void {
  const length = document.documentElement.scrollHeight - window.innerHeight;
  remembered = { path, line, progress: length > 0 ? window.scrollY / length : 0 };
}

/** The remembered place, once. */
export function takePlace(path: string): Place {
  const place = remembered;
  remembered = null;
  return place?.path === path ? place : { line: 1, progress: 0 };
}

export function restorePlace(path: string): void {
  const { line } = takePlace(path);
  if (line <= 1) return;
  const blocks = [...document.querySelectorAll<HTMLElement>('#content [data-line]')];
  blocks.findLast((block) => Number(block.dataset.line) <= line)?.scrollIntoView();
}

function readTopLine(): number {
  const blocks = [...document.querySelectorAll<HTMLElement>('#content [data-line]')];
  if (window.scrollY < 80) return 1;
  const top = blocks.find((block) => block.getBoundingClientRect().bottom > 64);
  return Number(top?.dataset.line ?? 1);
}
