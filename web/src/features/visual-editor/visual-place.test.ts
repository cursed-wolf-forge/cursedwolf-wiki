import { expect, test } from 'vitest';
import { findBlockIndex } from './visual-place.ts';

test.each([
  { line: 1, block: 0 },
  { line: 3, block: 1 },
  { line: 4, block: 1 },
  { line: 6, block: 2 },
  { line: 99, block: 2 },
])('line $line is in block $block', ({ line, block }) => {
  expect(findBlockIndex('# Title\n\n- one\n- two\n\nEnd.\n', line)).toBe(block);
});

test('a page without text has only its first block', () => {
  expect(findBlockIndex('', 5)).toBe(0);
});
