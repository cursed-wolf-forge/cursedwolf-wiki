import { expect, test } from 'vitest';
import { restoreUntouchedLines } from './restore-untouched-lines.ts';

/** Stands in for the editor's own way of writing a table. */
function squeeze(markdown: string): string {
  return markdown.replace(/ +\|/g, ' |').replace(/-+/g, '-');
}

test('puts back the lines of an edited block that say the same', () => {
  const source = '| Tea  |\n| ---- |\n| Mint |\n| Sage |';
  const output = '| Tea |\n| - |\n| Mint leaf |\n| Sage |';
  expect(restoreUntouchedLines(source, output, squeeze)).toBe(
    '| Tea  |\n| ---- |\n| Mint leaf |\n| Sage |',
  );
});

test('keeps what the editor wrote when the original would read differently', () => {
  const output = 'New text';
  expect(restoreUntouchedLines('Old text here', output, countLetters)).toBe(output);
});

function countLetters(markdown: string): string {
  return `${markdown.length}`;
}
