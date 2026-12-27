import { expect, test } from 'vitest';
import { findUnintendedChanges } from './find-unintended-changes.ts';

test('finds a block that was rewritten away from the edit', () => {
  const before = 'One.\n\nTwo.\n\n* a\n* b\n';
  const after = 'One more.\n\nTwo.\n\n- a\n- b\n';
  expect(findUnintendedChanges(before, after)).toEqual([{ before: '* a\n* b', after: '- a\n- b' }]);
});

test('accepts a change to what a block says', () => {
  expect(findUnintendedChanges('One.\n\nTwo.\n', 'One.\n\nTwo more.\n')).toEqual([]);
});

test('accepts a new list marker beside a removed block', () => {
  const before = '- a\n\nBetween.\n\n- b\n';
  const after = '- a\n\n* b\n';
  expect(findUnintendedChanges(before, after)).toEqual([]);
});

test('finds nothing in an unchanged page', () => {
  const page = '# One\n\n| A |\n|---|\n| 1 |\n';
  expect(findUnintendedChanges(page, page)).toEqual([]);
});

test('finds each block of a page that was reformatted without an edit', () => {
  const changes = findUnintendedChanges('* a\n\n***\n', '- a\n\n---\n');
  expect(changes).toHaveLength(2);
});
