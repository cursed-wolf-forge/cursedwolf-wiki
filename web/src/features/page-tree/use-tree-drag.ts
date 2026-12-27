import { type DragEvent, useRef, useState } from 'react';
import { usePhone } from '../../lib/use-media.ts';
import { toParentPath } from '../../lib/page-links.ts';
import { useMovePage } from '../organising/use-move-page.ts';
import { isInside, listChildren, type TreeNode } from './build-tree.ts';

const OPEN_DELAY = 600;

type Drop = { path: string; zone: 'before' | 'inside' | 'after' };

export type TreeDrag = ReturnType<typeof useTreeDrag>;

/** Drag and drop with the browser's own events, so Esc cancels. Move in the page menu does the same. */
export function useTreeDrag(tree: TreeNode[], openPage: (path: string, open: boolean) => void) {
  const [dragged, setDragged] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const opening = useRef<{ path: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const movePage = useMovePage();
  const phone = usePhone();

  const stopOpening = () => {
    clearTimeout(opening.current?.timer);
    opening.current = null;
  };
  const finish = () => {
    stopOpening();
    setDragged(null);
    setDrop(null);
  };

  const toRowProps = (path: string, isOpen: boolean) => ({
    draggable: !phone,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', path);
      setDragged(path);
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (dragged === null || isInside(path, dragged)) {
        setDrop(null);
        stopOpening();
        return;
      }
      event.preventDefault();
      const zone = toZone(event, isOpen);
      if (drop?.path !== path || drop.zone !== zone) setDrop({ path, zone });
      if (zone !== 'inside' || isOpen) stopOpening();
      else if (opening.current?.path !== path) {
        stopOpening();
        opening.current = { path, timer: setTimeout(() => openPage(path, true), OPEN_DELAY) };
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      if (dragged !== null && drop !== null) {
        const place = toPlace(tree, dragged, drop);
        if (place !== null) movePage.mutate({ path: dragged, ...place });
        if (drop.zone === 'inside') openPage(drop.path, true);
      }
      finish();
    },
    onDragEnd: finish,
  });

  return { dragging: dragged !== null, drop, toRowProps };
}

function toZone(event: DragEvent<HTMLElement>, isOpen: boolean): Drop['zone'] {
  const box = event.currentTarget.getBoundingClientRect();
  const position = (event.clientY - box.top) / box.height;
  if (position < 0.28) return 'before';
  return position > 0.72 && !isOpen ? 'after' : 'inside';
}

/** Where a drop puts the page, or null when it is already there. */
export function toPlace(
  tree: TreeNode[],
  dragged: string,
  drop: Drop,
): { parent: string; order: number } | null {
  const parent = drop.zone === 'inside' ? drop.path : toParentPath(drop.path);
  const siblings = listChildren(tree, parent).map((page) => page.path);
  const others = siblings.filter((path) => path !== dragged);
  const beside = others.indexOf(drop.path);
  const order = { inside: others.length, before: beside, after: beside + 1 }[drop.zone];
  return siblings.indexOf(dragged) === order ? null : { parent, order };
}
