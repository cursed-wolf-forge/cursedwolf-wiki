import { Link } from '@tanstack/react-router';
import { ChevronRight, Ellipsis, House, Plus } from 'lucide-react';
import { type CSSProperties, useEffect, useRef } from 'react';
import { IconButton } from '#ui/button.tsx';
import { Menu } from '#ui/menu.tsx';
import { VisuallyHidden } from '#ui/visually-hidden.tsx';
import { useNewPage } from '../editing/use-new-page.ts';
import { PageMenuItems } from '../organising/page-menu-items.tsx';
import type { TreeNode } from './build-tree.ts';
import styles from './page-tree.module.css';
import type { TreeDrag } from './use-tree-drag.ts';

type TreeRowProps = {
  node: TreeNode;
  depth: number;
  current: string;
  open: string[];
  onOpenChange: (path: string, open: boolean) => void;
  drafts: Set<string>;
  drag: TreeDrag;
};

export function TreeRow(props: TreeRowProps) {
  const { node, depth, current, open, onOpenChange, drafts, drag } = props;
  const { path, title } = node.page;
  const newPage = useNewPage();
  const row = useRef<HTMLDivElement>(null);
  const isCurrent = path === current;
  const isHome = path === '';
  const hasChildren = node.children.length > 0;
  const isOpen = hasChildren && open.includes(path);

  useEffect(() => {
    if (isCurrent) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isCurrent]);

  return (
    <li>
      <div
        ref={row}
        className={styles.row}
        style={{ '--depth': Math.min(depth, 6) } as CSSProperties}
        data-current={isCurrent || undefined}
        data-drop={drag.drop?.path === path ? drag.drop.zone : undefined}
        {...(!isHome && drag.toRowProps(path, isOpen))}
      >
        {hasChildren ? (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={isOpen}
            aria-label={`Pages in ${title}`}
            onClick={() => onOpenChange(path, !isOpen)}
          >
            <ChevronRight size={16} aria-hidden />
          </button>
        ) : (
          <span className={styles.toggle}>{isHome && <House size={15} aria-hidden />}</span>
        )}
        <Link
          to="/$"
          params={{ _splat: path }}
          className={styles.link}
          title={title}
          draggable={false}
          aria-current={isCurrent ? 'page' : undefined}
        >
          <span>{title}</span>
          {drafts.has(path) && (
            <span className={styles.draft} title="Unsaved changes">
              <VisuallyHidden>(unsaved changes)</VisuallyHidden>
            </span>
          )}
        </Link>
        <div className={styles.actions}>
          {!isHome && (
            <Menu
              label={`Actions for ${title}`}
              trigger={(trigger) => (
                <IconButton {...trigger} label={`Actions for ${title}`} title="Actions">
                  <Ellipsis size={16} aria-hidden />
                </IconButton>
              )}
            >
              <PageMenuItems path={path} />
            </Menu>
          )}
          <IconButton
            label={isHome ? 'New page' : `New page in ${title}`}
            title={isHome ? 'New page' : 'New page inside'}
            className={styles.add}
            onClick={() => newPage(path)}
          >
            <Plus size={16} aria-hidden />
          </IconButton>
        </div>
      </div>
      {isOpen && (
        <ul>
          {node.children.map((child) => (
            <TreeRow key={child.page.path} {...props} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
