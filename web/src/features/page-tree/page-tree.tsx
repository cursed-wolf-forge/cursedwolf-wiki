import { useLocation } from '@tanstack/react-router';
import { useEffect, useMemo } from 'react';
import * as z from 'zod/mini';
import { Button } from '#ui/button.tsx';
import { Skeleton } from '#ui/skeleton.tsx';
import { useTree } from '../../lib/queries.ts';
import { useStored } from '../../lib/use-stored.ts';
import { useDrafts } from '../editing/use-drafts.ts';
import { buildTree, listAncestors } from './build-tree.ts';
import styles from './page-tree.module.css';
import { TreeRow } from './tree-row.tsx';
import { useTreeDrag } from './use-tree-drag.ts';

export function PageTree() {
  const { data, error, refetch } = useTree();
  const current = useLocation().pathname.slice(1);
  const [open, setOpen] = useStored('open-pages', z.array(z.string()), []);
  const drafts = useDrafts().paths;
  const tree = useMemo(() => buildTree(data?.pages ?? []), [data]);
  const setPageOpen = (path: string, isOpen: boolean) =>
    setOpen(isOpen ? [...new Set([...open, path])] : open.filter((other) => other !== path));
  const drag = useTreeDrag(tree, setPageOpen);

  useEffect(() => {
    const missing = listAncestors(current).filter((path) => !open.includes(path));
    if (missing.length > 0) setOpen([...open, ...missing]);
    // oxlint-disable-next-line react/exhaustive-deps -- closing a parent by hand must hold
  }, [current]);

  if (data === undefined) {
    return error === null ? (
      <div className={styles.placeholder}>
        <Skeleton lines={8} />
      </div>
    ) : (
      <div className={styles.placeholder}>
        <p>Couldn't load the page list.</p>
        <Button onClick={() => void refetch()}>Retry</Button>
      </div>
    );
  }

  const home = data.pages.find((page) => page.path === '');
  return (
    <ul className={styles.tree} data-dragging={drag.dragging || undefined}>
      {home !== undefined && (
        <TreeRow
          node={{ page: home, children: [] }}
          depth={0}
          current={current}
          open={open}
          onOpenChange={setPageOpen}
          drafts={drafts}
          drag={drag}
        />
      )}
      {tree.map((node) => (
        <TreeRow
          key={node.page.path}
          node={node}
          depth={0}
          current={current}
          open={open}
          onOpenChange={setPageOpen}
          drafts={drafts}
          drag={drag}
        />
      ))}
      {tree.length === 0 && <li className={styles.placeholder}>No pages yet</li>}
    </ul>
  );
}
