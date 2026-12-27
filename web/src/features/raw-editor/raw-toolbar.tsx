import type { EditorView } from '@codemirror/view';
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  Quote,
  Table,
} from 'lucide-react';
import { useRef } from 'react';
import { IconButton } from '#ui/button.tsx';
import { MOD_LABEL } from '../../lib/use-shortcut.ts';
import { applyFormat, type Format } from './format-commands.ts';
import styles from './raw-toolbar.module.css';

const LIST = /^(?:- \[[ xX]\] |[-*+] |\d+[.)] )/;

const FORMATS: { label: string; Icon: LucideIcon; format: Format; starts?: true }[] = [
  {
    label: 'Heading 2',
    Icon: Heading2,
    format: { kind: 'prefix', prefix: '## ', pattern: /^#{1,6} / },
  },
  {
    label: 'Heading 3',
    Icon: Heading3,
    format: { kind: 'prefix', prefix: '### ', pattern: /^#{1,6} / },
  },
  {
    label: `Bold (${MOD_LABEL}+B)`,
    Icon: Bold,
    format: { kind: 'wrap', marker: '**' },
    starts: true,
  },
  { label: `Italic (${MOD_LABEL}+I)`, Icon: Italic, format: { kind: 'wrap', marker: '_' } },
  { label: 'Code', Icon: Code, format: { kind: 'wrap', marker: '`' } },
  {
    label: 'Bullet list',
    Icon: List,
    format: { kind: 'prefix', prefix: '- ', pattern: LIST },
    starts: true,
  },
  {
    label: 'Numbered list',
    Icon: ListOrdered,
    format: { kind: 'prefix', prefix: '1. ', pattern: LIST },
  },
  {
    label: 'Task list',
    Icon: ListChecks,
    format: { kind: 'prefix', prefix: '- [ ] ', pattern: LIST },
  },
  {
    label: 'Quote',
    Icon: Quote,
    format: { kind: 'prefix', prefix: '> ', pattern: /^> ?/ },
    starts: true,
  },
  {
    label: 'Table',
    Icon: Table,
    format: {
      kind: 'block',
      text: '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |',
      select: 'Column 1',
    },
  },
];

type RawToolbarProps = {
  view: () => EditorView | null;
  onLink: () => void;
  onImages: (files: File[]) => void;
};

export function RawToolbar({ view, onLink, onImages }: RawToolbarProps) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div role="toolbar" aria-label="Formatting" className={styles.toolbar}>
      {FORMATS.map(({ label, Icon, format, starts }) => (
        <IconButton
          key={label}
          label={label}
          className={starts && styles.starts}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            const editor = view();
            if (editor !== null) applyFormat(editor, format);
          }}
        >
          <Icon size={18} aria-hidden />
        </IconButton>
      ))}
      <IconButton label={`Link (${MOD_LABEL}+K)`} onClick={onLink}>
        <Link2 size={18} aria-hidden />
      </IconButton>
      <IconButton label="Image" onClick={() => picker.current?.click()}>
        <ImagePlus size={18} aria-hidden />
      </IconButton>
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
    </div>
  );
}
