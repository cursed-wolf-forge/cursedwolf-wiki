import type { Ctx } from '@milkdown/kit/ctx';
import type { EditorView } from '@milkdown/kit/prose/view';
import { type Command, Selection } from '@milkdown/kit/prose/state';
import { commandsCtx } from '@milkdown/kit/core';
import { addRowAfterCommand, addRowBeforeCommand } from '@milkdown/kit/preset/gfm';
import {
  addColumnAfter,
  addColumnBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  isInTable,
  moveTableColumn,
  moveTableRow,
  selectedRect,
  TableMap,
} from '@milkdown/kit/prose/tables';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ellipsis,
  EllipsisVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import { type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';
import { Menu, MenuItem, MenuSeparator } from '#ui/menu.tsx';
import styles from './visual-editor.module.css';
import { required } from './required.ts';

type TableMenusProps = { ctx: Ctx; view: EditorView; frame: RefObject<HTMLElement | null> };

/** Buttons at the edges of the table for the row and the column the cursor is in. */
export function TableMenus({ ctx, view, frame }: TableMenusProps) {
  const row = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const { state } = view;
  const rect = isInTable(state) ? selectedRect(state) : null;

  useLayoutEffect(() => {
    if (!rect) return;
    const cellPos = rect.tableStart + required(rect.map.map[rect.top * rect.map.width + rect.left]);
    const cell = view.nodeDOM(cellPos) as HTMLElement;
    const box = required(cell.closest('table'));
    const place = () => {
      const outer = required(frame.current).getBoundingClientRect();
      const bounds = box.getBoundingClientRect();
      const at = cell.getBoundingClientRect();
      // Over the start of the column's text, where the cursor is likely to be.
      const start = at.left + 26;
      const isShown = start > bounds.left && start < bounds.right;
      required(row.current).style.transform =
        `translate(${bounds.left - outer.left}px, ${at.top + at.height / 2 - outer.top}px)`;
      required(column.current).style.transform =
        `translate(${start - outer.left}px, ${bounds.top - outer.top}px)`;
      required(column.current).style.visibility = isShown ? 'visible' : 'hidden';
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    observer.observe(required(frame.current));
    box.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      box.removeEventListener('scroll', place);
    };
  });

  if (!rect) return null;
  const { top, bottom, left, right, map, table } = rect;
  const run = (command: Command) => () => {
    command(view.state, view.dispatch, view);
    view.focus();
  };
  const addRow = (side: 'above' | 'below') => () => {
    const command = side === 'above' ? addRowBeforeCommand : addRowAfterCommand;
    ctx.get(commandsCtx).call(command.key);
    view.focus();
  };
  const move = (line: 'row' | 'column', by: -1 | 1) => () => {
    const [from, create] = line === 'row' ? [top, moveTableRow] : [left, moveTableColumn];
    create({ from, to: from + by, select: false })(view.state, (tr) => {
      const moved = TableMap.get(required(tr.doc.nodeAt(rect.tableStart - 1)));
      const toRow = line === 'row' ? top + by : top;
      const toColumn = line === 'column' ? left + by : left;
      const cell = rect.tableStart + required(moved.map[toRow * moved.width + toColumn]);
      view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(cell + 1))));
    });
    view.focus();
  };
  const isHeader = top === 0;
  const align = (alignment: string) => () => {
    const { tr } = view.state;
    for (const cell of map.cellsInRect({ left, right, top: 0, bottom: map.height }))
      tr.setNodeAttribute(rect.tableStart + cell, 'alignment', alignment);
    view.dispatch(tr);
    view.focus();
  };
  const alignment = required(table.nodeAt(required(map.map[left]))).attrs.alignment ?? 'left';

  return (
    <>
      <div ref={row} className={styles.rowHandle}>
        <Handle label="Row options" icon={<EllipsisVertical size={16} aria-hidden />}>
          {!isHeader && (
            <MenuItem icon={<Plus size={16} />} onSelect={addRow('above')}>
              Add row above
            </MenuItem>
          )}
          <MenuItem icon={<Plus size={16} />} onSelect={addRow('below')}>
            Add row below
          </MenuItem>
          {top > 1 && (
            <MenuItem icon={<ArrowUp size={16} />} onSelect={move('row', -1)}>
              Move row up
            </MenuItem>
          )}
          {!isHeader && bottom < map.height && (
            <MenuItem icon={<ArrowDown size={16} />} onSelect={move('row', 1)}>
              Move row down
            </MenuItem>
          )}
          <MenuSeparator />
          {!isHeader && map.height > 2 && (
            <MenuItem icon={<Trash2 size={16} />} danger onSelect={run(deleteRow)}>
              Delete row
            </MenuItem>
          )}
          <MenuItem icon={<Trash2 size={16} />} danger onSelect={run(deleteTable)}>
            Delete table
          </MenuItem>
        </Handle>
      </div>
      <div ref={column} className={styles.columnHandle}>
        <Handle label="Column options" icon={<Ellipsis size={16} aria-hidden />}>
          <MenuItem icon={<Plus size={16} />} onSelect={run(addColumnBefore)}>
            Add column left
          </MenuItem>
          <MenuItem icon={<Plus size={16} />} onSelect={run(addColumnAfter)}>
            Add column right
          </MenuItem>
          {left > 0 && (
            <MenuItem icon={<ArrowLeft size={16} />} onSelect={move('column', -1)}>
              Move column left
            </MenuItem>
          )}
          {right < map.width && (
            <MenuItem icon={<ArrowRight size={16} />} onSelect={move('column', 1)}>
              Move column right
            </MenuItem>
          )}
          <MenuSeparator />
          {ALIGNMENTS.map(({ value, label, Icon }) => (
            <MenuItem
              key={value}
              icon={<Icon size={16} />}
              checked={alignment === value}
              onSelect={align(value)}
            >
              {label}
            </MenuItem>
          ))}
          {map.width > 1 && (
            <>
              <MenuSeparator />
              <MenuItem icon={<Trash2 size={16} />} danger onSelect={run(deleteColumn)}>
                Delete column
              </MenuItem>
            </>
          )}
        </Handle>
      </div>
    </>
  );
}

const ALIGNMENTS = [
  { value: 'left', label: 'Align left', Icon: AlignLeft },
  { value: 'center', label: 'Align centre', Icon: AlignCenter },
  { value: 'right', label: 'Align right', Icon: AlignRight },
];

type HandleProps = { label: string; icon: ReactNode; children: ReactNode };

function Handle({ label, icon, children }: HandleProps) {
  return (
    <Menu
      label={label}
      trigger={(props) => (
        <button type="button" {...props} className={styles.handle} title={label} aria-label={label}>
          {icon}
        </button>
      )}
    >
      {children}
    </Menu>
  );
}
