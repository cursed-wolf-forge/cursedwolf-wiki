import type { TreePage } from '../../contract/contract.ts';
import { toParentPath } from '../../lib/page-links.ts';

export type TreeNode = { page: TreePage; children: TreeNode[] };

/** Nests pages by path. A page whose parent is missing goes under its nearest existing ancestor. */
export function buildTree(pages: TreePage[]): TreeNode[] {
  const nodes = new Map(
    pages.map((page) => [page.path, { page, children: new Array<TreeNode>() }] as const),
  );
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    if (node.page.path === '') continue;
    let parent = toParentPath(node.page.path);
    while (parent !== '' && !nodes.has(parent)) parent = toParentPath(parent);
    const siblings = parent === '' ? roots : nodes.get(parent)?.children;
    siblings?.push(node);
  }
  for (const node of nodes.values()) node.children.sort(compareNodes);
  return roots.toSorted(compareNodes);
}

export function listAncestors(path: string): string[] {
  const parent = toParentPath(path);
  return parent === '' ? [] : [...listAncestors(parent), parent];
}

/** The pages directly under a path, in the order the tree shows them. */
export function listChildren(tree: TreeNode[], path: string): TreePage[] {
  const node = path === '' ? { children: tree } : findNode(tree, path);
  return node === undefined ? [] : node.children.map((child) => child.page);
}

export function countDescendants(pages: TreePage[], path: string): number {
  return pages.filter((page) => isInside(page.path, path) && page.path !== path).length;
}

export function isInside(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

function findNode(nodes: TreeNode[], path: string): TreeNode | undefined {
  for (const node of nodes) {
    if (node.page.path === path) return node;
    if (isInside(path, node.page.path)) return findNode(node.children, path);
  }
  return undefined;
}

function compareNodes(a: TreeNode, b: TreeNode): number {
  const byOrder =
    (a.page.order ?? Number.MAX_SAFE_INTEGER) - (b.page.order ?? Number.MAX_SAFE_INTEGER);
  return byOrder || a.page.title.localeCompare(b.page.title, 'en', { numeric: true });
}
