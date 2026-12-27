import { redo, undo } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';
import {
  Bold,
  ChevronRight,
  Code,
  Code2,
  Ellipsis,
  Heading2,
  Heading3,
  Heading4,
  Image,
  Info,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Table,
  Undo2,
} from 'lucide-react';
import { useRef } from 'react';
import { IconButton } from '#ui/button.tsx';
import { Menu, MenuItem } from '#ui/menu.tsx';
import { TextStyleButton, Toolbar, ToolbarButton, ToolbarSeparator } from '#ui/toolbar.tsx';
import { ALERT_LOOKS } from '../markdown/alert-looks.ts';
import { ALERT_KINDS } from '../markdown/alerts.ts';
import { applyFormat, type Format } from './format-commands.ts';

const LIST = /^(?:- \[[ xX]\] |[-*+] |\d+[.)] )/;

const TEXT_STYLES = [
  { level: 0, label: 'Text', Icon: Pilcrow },
  { level: 2, label: 'Heading 2', Icon: Heading2 },
  { level: 3, label: 'Heading 3', Icon: Heading3 },
  { level: 4, label: 'Heading 4', Icon: Heading4 },
];

type RawToolbarProps = {
  view: () => EditorView | null;
  /** The heading level of the line the cursor is on, or 0 for text. */
  level: number;
  canUndo: boolean;
  canRedo: boolean;
  onLink: () => void;
  onImages: (files: File[]) => void;
};

export function RawToolbar({ view, level, canUndo, canRedo, onLink, onImages }: RawToolbarProps) {
  const picker = useRef<HTMLInputElement>(null);
  const apply = (format: Format) => () => {
    const editor = view();
    if (editor !== null) applyFormat(editor, format);
  };
  const run = (command: typeof undo) => () => {
    const editor = view();
    if (editor === null) return;
    command(editor);
    editor.focus();
  };
  const wrap = (marker: string) => apply({ kind: 'wrap', marker });
  const list = (prefix: string) => apply({ kind: 'prefix', prefix, pattern: LIST });
  const block = (text: string, select: string) => apply({ kind: 'block', text, select });
  const setLevel = (next: number) => {
    const prefix = next === 0 ? '' : `${'#'.repeat(next)} `;
    if (next !== level) apply({ kind: 'prefix', prefix, pattern: /^#{1,6} / })();
    else view()?.focus();
  };

  return (
    <Toolbar label="Formatting" onEscape={() => view()?.focus()}>
      <ToolbarButton
        label="Undo"
        Icon={Undo2}
        unavailable={canUndo ? null : 'Nothing to undo.'}
        onClick={run(undo)}
      />
      <ToolbarButton
        label="Redo"
        Icon={Redo2}
        unavailable={canRedo ? null : 'Nothing to redo.'}
        onClick={run(redo)}
      />
      <ToolbarSeparator />
      <Menu
        label="Text style"
        trigger={(props) => (
          <TextStyleButton {...props} current={level === 0 ? 'Text' : `Heading ${level}`} />
        )}
      >
        {TEXT_STYLES.map((style) => (
          <MenuItem
            key={style.level}
            icon={<style.Icon size={16} />}
            checked={style.level === level}
            onSelect={() => setLevel(style.level)}
          >
            {style.label}
          </MenuItem>
        ))}
      </Menu>
      <ToolbarSeparator />
      <ToolbarButton label="Bold" Icon={Bold} onClick={wrap('**')} />
      <ToolbarButton label="Italic" Icon={Italic} onClick={wrap('_')} />
      <ToolbarButton label="Inline code" Icon={Code} onClick={wrap('`')} />
      <ToolbarButton label="Link" Icon={Link} onClick={onLink} />
      <ToolbarSeparator />
      <ToolbarButton label="Bullet list" Icon={List} onClick={list('- ')} />
      <ToolbarButton label="Numbered list" Icon={ListOrdered} onClick={list('1. ')} />
      <ToolbarButton label="Task list" Icon={ListTodo} onClick={list('- [ ] ')} />
      <ToolbarSeparator />
      <ToolbarButton
        label="Table"
        Icon={Table}
        onClick={block(
          '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |',
          'Column 1',
        )}
      />
      <ToolbarButton label="Image" Icon={Image} onClick={() => picker.current?.click()} />
      <Menu
        label="Alert"
        trigger={(props) => (
          <IconButton {...props} label="Alert">
            <Info size={18} aria-hidden />
          </IconButton>
        )}
      >
        {ALERT_KINDS.map((kind) => {
          const { label, Icon } = ALERT_LOOKS[kind];
          return (
            <MenuItem
              key={kind}
              icon={<Icon size={16} />}
              onSelect={block(`> [!${kind.toUpperCase()}]\n> Write here`, 'Write here')}
            >
              {label}
            </MenuItem>
          );
        })}
      </Menu>
      <Menu
        label="More"
        trigger={(props) => (
          <IconButton {...props} label="More">
            <Ellipsis size={18} aria-hidden />
          </IconButton>
        )}
      >
        <MenuItem icon={<Strikethrough size={16} />} onSelect={wrap('~~')}>
          Strikethrough
        </MenuItem>
        <MenuItem icon={<Code2 size={16} />} onSelect={block('```\ncode\n```', 'code')}>
          Code block
        </MenuItem>
        <MenuItem
          icon={<Quote size={16} />}
          onSelect={apply({ kind: 'prefix', prefix: '> ', pattern: /^> ?/ })}
        >
          Quote
        </MenuItem>
        <MenuItem icon={<Minus size={16} />} onSelect={block('---', '')}>
          Divider
        </MenuItem>
        <MenuItem
          icon={<ChevronRight size={16} />}
          onSelect={block('<details>\n<summary>Title</summary>\n\nContent\n\n</details>', 'Title')}
        >
          Collapsible section
        </MenuItem>
      </Menu>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Choose images"
        onChange={(event) => {
          onImages([...(event.currentTarget.files ?? [])]);
          event.currentTarget.value = '';
        }}
      />
    </Toolbar>
  );
}
