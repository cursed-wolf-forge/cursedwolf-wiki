import { expect, test } from 'vitest';
import { toLine, toTop } from './scroll-sync.ts';

test('places between two blocks are in proportion, both ways', () => {
  const marks = [
    { line: 1, top: 0 },
    { line: 11, top: 100 },
    { line: 12, top: 500 },
  ];
  expect(toTop(marks, 6)).toBe(50);
  expect(toTop(marks, 11.5)).toBe(300);
  expect(toTop(marks, 40)).toBe(500);
  expect(toLine(marks, 50)).toBe(6);
  expect(toLine(marks, 300)).toBe(11.5);
  expect(toLine(marks, 9000)).toBe(12);
});
