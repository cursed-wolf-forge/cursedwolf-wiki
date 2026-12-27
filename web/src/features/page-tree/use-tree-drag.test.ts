import { expect, test } from 'vitest';
import { buildTree } from './build-tree.ts';
import { toPlace } from './use-tree-drag.ts';

test.each([
  ['a', { path: 'c', zone: 'after' }, { parent: '', order: 2 }],
  ['c', { path: 'a', zone: 'before' }, { parent: '', order: 0 }],
  ['a', { path: 'b', zone: 'before' }, null],
  ['a', { path: 'b', zone: 'inside' }, { parent: 'b', order: 1 }],
  ['b/x', { path: 'b', zone: 'inside' }, null],
  ['b/x', { path: 'b', zone: 'after' }, { parent: '', order: 2 }],
] as const)('dropping %j at %j gives %j', (dragged, drop, place) => {
  const tree = buildTree(
    ['a', 'b', 'b/x', 'c'].map((path, order) => ({
      path,
      title: path,
      order,
      empty: false,
      updatedAt: '2026-01-01T00:00:00Z',
      updatedBy: 'Alex',
    })),
  );
  expect(toPlace(tree, dragged, drop)).toEqual(place);
});
