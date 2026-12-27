import { diffArrays } from 'diff';

import { splitBlocks } from './split-blocks.ts';
import { required } from './required.ts';

/**
 * The editor writes a whole block again when any part of it changes. This puts
 * back the original text of the lines in it that still say the same, and drops
 * escapes that Markdown does not need.
 *
 * `normalise` reads Markdown and writes it the editor's way. It decides whether
 * two texts mean the same, so a result that would read differently is not used.
 */
export function restoreUntouchedLines(
  source: string,
  output: string,
  normalise: (markdown: string) => string,
): string {
  if (source === output) return output;

  const before = splitBlocks(source);
  const after = splitBlocks(output);
  const changes = diffArrays(
    before.map(({ text }) => text),
    after.map(({ text }) => text),
  );

  let restored = output.slice(0, after[0]?.from ?? 0);
  let end = after[0]?.from ?? 0;
  let beforeAt = 0;
  let afterAt = 0;
  let removed = '';
  for (const { value, added, removed: gone } of changes) {
    if (gone) {
      removed = sliceBlocks(source, before, beforeAt, value.length);
      beforeAt += value.length;
      continue;
    }
    const from = required(after[afterAt]).from;
    const text = sliceBlocks(output, after, afterAt, value.length);
    restored += output.slice(end, from);
    restored += added ? restoreLines(removed, dropEscapes(text), normalise) : text;
    end = from + text.length;
    afterAt += value.length;
    if (!added) beforeAt += value.length;
    removed = '';
  }
  restored += output.slice(end);

  if (restored === output) return output;
  return normalise(restored) === normalise(output) ? restored : output;
}

function sliceBlocks(
  text: string,
  blocks: { from: number; to: number }[],
  start: number,
  count: number,
): string {
  return text.slice(required(blocks[start]).from, required(blocks[start + count - 1]).to);
}

function restoreLines(
  original: string,
  written: string,
  normalise: (markdown: string) => string,
): string {
  if (original === '') return written;
  const originalLines = original.split('\n');
  const normalLines = dropEscapes(normalise(original)).replace(/\n$/, '').split('\n');
  if (originalLines.length !== normalLines.length) return written;

  let at = 0;
  const lines: string[] = [];
  for (const { value, added, removed } of diffArrays(normalLines, written.split('\n'))) {
    if (added) lines.push(...value);
    else if (!removed) lines.push(...originalLines.slice(at, at + value.length));
    if (!added) at += value.length;
  }
  return lines.join('\n');
}

/** `\&` and `\_` are needed only before an entity and at the edge of a word. */
function dropEscapes(text: string): string {
  return text.replace(/\\&(?!#?\w+;)/g, '&').replace(/(?<=[a-z0-9])\\_(?=[a-z0-9])/gi, '_');
}
