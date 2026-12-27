import { expect, test } from 'vitest';
import type { TreePage } from '../../contract/contract.ts';
import { buildTree, countDescendants, listAncestors, listChildren } from './build-tree.ts';

test('sorts by order, then title, with unordered pages last', () => {
  const pages = [
    toPage('page-10', 'Page 10'),
    toPage('page-2', 'Page 2'),
    toPage('second', 'Second', 1),
    toPage('first', 'First', 0),
  ];
  expect(buildTree(pages).map((node) => node.page.path)).toEqual([
    'first',
    'second',
    'page-2',
    'page-10',
  ]);
});

test('nests children whatever order they arrive in, and leaves the home page out', () => {
  const pages = [toPage('a/b/c', 'C'), toPage('a/b', 'B'), toPage('', 'Home'), toPage('a', 'A')];
  const tree = buildTree(pages);
  expect(tree).toHaveLength(1);
  expect(tree[0]?.children[0]?.children[0]?.page.path).toBe('a/b/c');
});

test('a page with a missing parent stays reachable', () => {
  const tree = buildTree([toPage('a', 'A'), toPage('a/gone/c', 'C'), toPage('lost/d', 'D')]);
  expect(listChildren(tree, 'a').map((page) => page.path)).toEqual(['a/gone/c']);
  expect(tree.map((node) => node.page.path)).toEqual(['a', 'lost/d']);
});

test('a path that only starts the same is not a child', () => {
  const pages = [toPage('car', 'Car'), toPage('car/tyres', 'Tyres'), toPage('car-park', 'Park')];
  expect(countDescendants(pages, 'car')).toBe(1);
  expect(listAncestors('a/b/c')).toEqual(['a', 'a/b']);
});

function toPage(path: string, title: string, order: number | null = null): TreePage {
  return { path, title, order, empty: false, updatedAt: '2026-01-01T00:00:00Z', updatedBy: 'Alex' };
}
