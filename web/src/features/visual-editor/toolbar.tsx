import type { Ctx } from '@milkdown/kit/ctx';
import type { Command } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { commandsCtx } from '@milkdown/kit/core';
import {
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleStrongCommand,
} from '@milkdown/kit/preset/commonmark';
import { getGfmFormat, toggleStrikethroughCommand } from '@milkdown/kit/preset/gfm';
import { redo, redoDepth, undo, undoDepth } from '@milkdown/kit/prose/history';
import { isInTable } from '@milkdown/kit/prose/tables';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  ChevronDown,
  Code,
  Ellipsis,
  Info,
  Italic,
  Link,
  Redo2,
  Strikethrough,
  Undo2,
} from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, useEffect, useRef } from 'react';
import { IconButton } from '#ui/button.tsx';
import { classNames } from '#ui/class-names.ts';
import { Menu, MenuItem, MenuSeparator } from '#ui/menu.tsx';
import type { BlockType } from './block-types.ts';
import { setLinkEditorOpen } from './link-editor-plugin.ts';
import { moveBlock } from './move-block.ts';
import { useKeyboardInset } from './use-keyboard-inset.ts';
import styles from './visual-editor.module.css';
import { required } from './required.ts';

type ToolbarProps = { ctx: Ctx; view: EditorView; blockTypes: BlockType[] };

/** The fixed toolbar. One Tab stop, with the arrow keys moving between its buttons. */
export function Toolbar({ ctx, view, blockTypes }: ToolbarProps) {
  const bar = useRef<HTMLDivElement>(null);
  const keyboardInset = useKeyboardInset();
  const { state } = view;
  const format = getGfmFormat(ctx);
  const inTable = isInTable(state);
  const isInCode = format.block === 'code_block';

  useEffect(() => {
    const buttons = buttonsIn(required(bar.current));
    if (!buttons.some((button) => button.getAttribute('tabindex') === '0'))
      buttons.forEach((button, index) => (button.tabIndex = index === 0 ? 0 : -1));
  });

  const run = (command: Command) => () => {
    command(view.state, view.dispatch, view);
    view.focus();
  };
  const call = (command: { key: typeof toggleStrongCommand.key }) => () => {
    ctx.get(commandsCtx).call(command.key);
    view.focus();
  };
  const byId = (id: string) => required(blockTypes.find((type) => type.id === id));
  const image = byId('image');
  const applyBlock = (type: BlockType) => () => {
    type.apply(ctx);
    view.focus();
  };

  const mark = (label: string, Icon: typeof Bold, isOn: boolean, onClick: () => void) => (
    <IconButton
      label={label}
      aria-pressed={isOn}
      aria-disabled={isInCode || undefined}
      title={isInCode ? `${label} is not available in a code block` : label}
      className={classNames(isOn && styles.pressed)}
      onClick={() => !isInCode && onClick()}
    >
      <Icon size={18} aria-hidden />
    </IconButton>
  );
  const block = (id: string, isOn = false) => {
    const type = byId(id);
    return (
      <IconButton
        label={type.label}
        aria-pressed={isOn}
        aria-disabled={inTable || undefined}
        title={inTable ? `${type.label} is not available in a table` : type.label}
        className={classNames(isOn && styles.pressed)}
        onClick={() => !inTable && applyBlock(type)()}
      >
        <type.Icon size={18} aria-hidden />
      </IconButton>
    );
  };
  const blockItem = (id: string, isOn?: boolean) => {
    const type = byId(id);
    return (
      <MenuItem icon={<type.Icon size={16} />} checked={isOn} onSelect={applyBlock(type)}>
        {type.label}
      </MenuItem>
    );
  };
  const currentText =
    format.headingLevel === null ? 'Text' : `Heading ${String(format.headingLevel)}`;

  return (
    <div
      ref={bar}
      role="toolbar"
      tabIndex={-1}
      aria-label="Formatting"
      className={styles.toolbar}
      style={{ '--keyboard-inset': `${keyboardInset}px` } as CSSProperties}
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') view.focus();
        else moveBetweenButtons(event);
      }}
      onFocus={(event) => {
        const buttons = buttonsIn(event.currentTarget);
        if (!buttons.includes(event.target as unknown as HTMLButtonElement)) return;
        buttons.forEach(
          (button) => (button.tabIndex = button === (event.target as unknown) ? 0 : -1),
        );
      }}
    >
      <Menu
        label="Text style"
        trigger={(props) => (
          <button
            type="button"
            {...props}
            className={styles.textStyle}
            disabled={inTable || isInCode}
            title={inTable ? 'A table cell can only hold text' : 'Text style'}
            aria-label={`Text style, ${currentText}`}
          >
            {currentText}
            <ChevronDown size={14} aria-hidden />
          </button>
        )}
      >
        {blockItem('text', format.headingLevel === null)}
        {blockItem('heading-2', format.headingLevel === 2)}
        {blockItem('heading-3', format.headingLevel === 3)}
        {blockItem('heading-4', format.headingLevel === 4)}
      </Menu>
      <Separator />
      {mark('Bold', Bold, format.strong, call(toggleStrongCommand))}
      {mark('Italic', Italic, format.emphasis, call(toggleEmphasisCommand))}
      {mark('Inline code', Code, format.inlineCode, call(toggleInlineCodeCommand))}
      {mark('Link', Link, format.link !== null, () => setLinkEditorOpen(view, true))}
      <Separator />
      {block('bullet', format.list === 'bullet')}
      {block('ordered', format.list === 'ordered')}
      {block('task', format.list === 'task')}
      <Separator />
      {block('table')}
      <IconButton label={image.label} onClick={() => image.apply(ctx)}>
        <image.Icon size={18} aria-hidden />
      </IconButton>
      <Menu
        label="Alert"
        trigger={(props) => (
          <IconButton
            {...props}
            label="Alert"
            title={inTable ? 'Alerts are not available in a table' : 'Alert'}
            disabled={inTable}
          >
            <Info size={18} aria-hidden />
          </IconButton>
        )}
      >
        {blockItem('note')}
        {blockItem('tip')}
        {blockItem('important')}
        {blockItem('warning')}
        {blockItem('caution')}
      </Menu>
      <Menu
        label="More"
        trigger={(props) => (
          <IconButton {...props} label="More">
            <Ellipsis size={18} aria-hidden />
          </IconButton>
        )}
      >
        {!isInCode && (
          <MenuItem
            icon={<Strikethrough size={16} />}
            checked={format.strikethrough}
            onSelect={call(toggleStrikethroughCommand)}
          >
            Strikethrough
          </MenuItem>
        )}
        {!inTable && (
          <>
            {blockItem('code')}
            {blockItem('quote')}
            {blockItem('divider')}
            {blockItem('details')}
            <MenuSeparator />
            <MenuItem
              icon={<ArrowUp size={16} />}
              shortcut="Alt+Shift+Up"
              onSelect={run(moveBlock(-1))}
            >
              Move block up
            </MenuItem>
            <MenuItem
              icon={<ArrowDown size={16} />}
              shortcut="Alt+Shift+Down"
              onSelect={run(moveBlock(1))}
            >
              Move block down
            </MenuItem>
          </>
        )}
        {undoDepth(state) + redoDepth(state) > 0 && <MenuSeparator />}
        {undoDepth(state) > 0 && (
          <MenuItem icon={<Undo2 size={16} />} onSelect={run(undo)}>
            Undo
          </MenuItem>
        )}
        {redoDepth(state) > 0 && (
          <MenuItem icon={<Redo2 size={16} />} onSelect={run(redo)}>
            Redo
          </MenuItem>
        )}
      </Menu>
    </div>
  );
}

function Separator() {
  return <hr aria-orientation="vertical" className={styles.separator} />;
}

function buttonsIn(bar: HTMLElement): HTMLButtonElement[] {
  return [...bar.querySelectorAll<HTMLButtonElement>(':scope > button')];
}

function moveBetweenButtons(event: KeyboardEvent<HTMLElement>): void {
  const buttons = buttonsIn(event.currentTarget).filter((button) => !button.disabled);
  const current = buttons.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  const next = {
    ArrowRight: (current + 1) % buttons.length,
    ArrowLeft: (current - 1 + buttons.length) % buttons.length,
    Home: 0,
    End: buttons.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  required(buttons[next]).focus();
}
