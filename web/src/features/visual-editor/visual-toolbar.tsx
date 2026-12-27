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
  Code,
  Ellipsis,
  Info,
  Italic,
  Link,
  Redo2,
  Strikethrough,
  Undo2,
} from 'lucide-react';
import { IconButton } from '#ui/button.tsx';
import { Menu, MenuItem, MenuSeparator } from '#ui/menu.tsx';
import { TextStyleButton, Toolbar, ToolbarButton, ToolbarSeparator } from '#ui/toolbar.tsx';
import type { BlockType } from './block-types.ts';
import { setLinkEditorOpen } from './link-editor-plugin.ts';
import { moveBlock } from './move-block.ts';
import { required } from './required.ts';

type VisualToolbarProps = { ctx: Ctx; view: EditorView; blockTypes: BlockType[] };

export function VisualToolbar({ ctx, view, blockTypes }: VisualToolbarProps) {
  const { state } = view;
  const format = getGfmFormat(ctx);
  const inTable = isInTable(state);
  const isInCode = format.block === 'code_block';

  const run = (command: Command) => () => {
    command(view.state, view.dispatch, view);
    view.focus();
  };
  const call = (command: { key: typeof toggleStrongCommand.key }) => () => {
    ctx.get(commandsCtx).call(command.key);
    view.focus();
  };
  const byId = (id: string) => required(blockTypes.find((type) => type.id === id));
  const table = byId('table');
  const image = byId('image');
  const applyBlock = (type: BlockType) => () => {
    type.apply(ctx);
    view.focus();
  };

  const noMarks = isInCode ? 'Not available in a code block.' : null;
  const noBlocks = inTable ? 'Not available in a table.' : null;
  const block = (id: string, isOn: boolean) => {
    const type = byId(id);
    return (
      <ToolbarButton
        label={type.label}
        Icon={type.Icon}
        pressed={isOn}
        unavailable={noBlocks}
        onClick={applyBlock(type)}
      />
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
    <Toolbar label="Formatting" onEscape={() => view.focus()}>
      <Menu
        label="Text style"
        trigger={(props) => (
          <TextStyleButton
            {...props}
            current={currentText}
            disabled={inTable || isInCode}
            title={inTable ? 'A table cell can only hold text' : 'Text style'}
          />
        )}
      >
        {blockItem('text', format.headingLevel === null)}
        {blockItem('heading-2', format.headingLevel === 2)}
        {blockItem('heading-3', format.headingLevel === 3)}
        {blockItem('heading-4', format.headingLevel === 4)}
      </Menu>
      <ToolbarSeparator />
      <ToolbarButton
        label="Bold"
        Icon={Bold}
        pressed={format.strong}
        unavailable={noMarks}
        onClick={call(toggleStrongCommand)}
      />
      <ToolbarButton
        label="Italic"
        Icon={Italic}
        pressed={format.emphasis}
        unavailable={noMarks}
        onClick={call(toggleEmphasisCommand)}
      />
      <ToolbarButton
        label="Inline code"
        Icon={Code}
        pressed={format.inlineCode}
        unavailable={noMarks}
        onClick={call(toggleInlineCodeCommand)}
      />
      <ToolbarButton
        label="Link"
        Icon={Link}
        pressed={format.link !== null}
        unavailable={noMarks}
        onClick={() => setLinkEditorOpen(view, true)}
      />
      <ToolbarSeparator />
      {block('bullet', format.list === 'bullet')}
      {block('ordered', format.list === 'ordered')}
      {block('task', format.list === 'task')}
      <ToolbarSeparator />
      <ToolbarButton
        label={table.label}
        Icon={table.Icon}
        unavailable={noBlocks}
        onClick={applyBlock(table)}
      />
      <ToolbarButton label={image.label} Icon={image.Icon} onClick={() => image.apply(ctx)} />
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
    </Toolbar>
  );
}
