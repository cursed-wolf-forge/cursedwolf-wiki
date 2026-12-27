import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Dialog } from '#ui/dialog.tsx';
import { Notice } from '#ui/notice.tsx';
import { toParentPath } from '../../lib/page-links.ts';
import { useTree } from '../../lib/queries.ts';
import { buildTree, isInside, listAncestors, listChildren } from '../page-tree/build-tree.ts';
import styles from './move-dialog.module.css';
import { PagePicker } from './page-picker.tsx';
import { useMovePage } from './use-move-page.ts';

type MoveDialogProps = { path: string; onClose: () => void };

export function MoveDialog({ path, onClose }: MoveDialogProps) {
  const { data } = useTree();
  const pages = useMemo(() => data?.pages ?? [], [data]);
  const tree = useMemo(() => buildTree(pages), [pages]);
  const [parent, setParent] = useState(toParentPath(path));
  const siblings = listChildren(tree, parent);
  const others = siblings.filter((page) => page.path !== path);
  const currentOrder = siblings.findIndex((page) => page.path === path);
  const [chosenOrder, setChosenOrder] = useState<number | null>(null);
  const order = chosenOrder ?? (currentOrder === -1 ? others.length : currentOrder);
  const unchanged = parent === toParentPath(path) && order === currentOrder;
  const movePage = useMovePage();
  const positionId = useId();
  const title = pages.find((page) => page.path === path)?.title ?? path;

  const options = useMemo(() => {
    const titles = new Map(pages.map((page) => [page.path, page.title]));
    const listed = pages
      .filter((page) => page.path !== '' && !isInside(page.path, path))
      .map((page) => ({
        value: page.path,
        label: page.title,
        detail: listAncestors(page.path)
          .map((ancestor) => titles.get(ancestor) ?? ancestor)
          .join(' / '),
      }))
      .toSorted((a, b) => a.value.localeCompare(b.value));
    return [{ value: '', label: 'Top level', detail: 'Not inside another page' }, ...listed];
  }, [pages, path]);

  return (
    <Dialog
      title={`Move "${title}"`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            look="primary"
            busy={movePage.isPending}
            disabled={unchanged || movePage.isPending}
            title={unchanged ? 'Choose a new place first' : undefined}
            onClick={() => movePage.mutate({ path, parent, order }, { onSuccess: onClose })}
          >
            {movePage.isPending ? 'Moving…' : 'Move page'}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <PagePicker
          label="Inside"
          options={options}
          value={parent}
          onChange={(value) => {
            setParent(value);
            setChosenOrder(null);
          }}
        />
        <div className={styles.position}>
          <label htmlFor={positionId}>Position</label>
          <div className={styles.select}>
            <select
              id={positionId}
              value={order}
              onChange={(event) => setChosenOrder(Number(event.target.value))}
            >
              <option value={0}>First</option>
              {others.map((page, index) => (
                <option key={page.path} value={index + 1}>
                  After {page.title}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden />
          </div>
        </div>
        {unchanged && <p className={styles.hint}>The page is already here. Choose a new place.</p>}
        {movePage.error !== null && (
          <Notice tone="danger">Couldn't move the page. {movePage.error.message}</Notice>
        )}
      </div>
    </Dialog>
  );
}
