import type { Ctx } from '@milkdown/kit/ctx';
import type { Node } from '@milkdown/kit/prose/model';
import type { LucideIcon } from 'lucide-react';
import { commandsCtx, editorViewCtx } from '@milkdown/kit/core';
import {
  toggleBlockquoteCommand,
  toggleBulletListCommand,
  toggleOrderedListCommand,
} from '@milkdown/kit/preset/commonmark';
import { createTable, toggleTaskListCommand } from '@milkdown/kit/preset/gfm';
import { setBlockType, wrapIn } from '@milkdown/kit/prose/commands';
import { Selection, TextSelection } from '@milkdown/kit/prose/state';
import {
  ChevronRight,
  Code2,
  Heading2,
  Heading3,
  Heading4,
  Image,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Pilcrow,
  Quote,
  Table,
} from 'lucide-react';
import type { AlertKind } from '../markdown/alerts.ts';
import { ALERT_LOOKS } from '../markdown/alert-looks.ts';
import { required } from './required.ts';

export type BlockType = {
  id: string;
  label: string;
  /** Other words that find it in the slash menu. */
  keywords: string;
  Icon: LucideIcon;
  apply: (ctx: Ctx) => void;
};

/** Every block that can be added, in the order the slash menu lists them. */
export function createBlockTypes(pickImages: () => void): BlockType[] {
  return [
    { id: 'text', label: 'Text', keywords: 'paragraph plain', Icon: Pilcrow, apply: toText },
    heading(2, Heading2),
    heading(3, Heading3),
    {
      id: 'bullet',
      label: 'Bullet list',
      keywords: 'unordered ul',
      Icon: List,
      apply: (ctx) => ctx.get(commandsCtx).call(toggleBulletListCommand.key),
    },
    {
      id: 'ordered',
      label: 'Numbered list',
      keywords: 'ordered ol',
      Icon: ListOrdered,
      apply: (ctx) => ctx.get(commandsCtx).call(toggleOrderedListCommand.key),
    },
    {
      id: 'task',
      label: 'Task list',
      keywords: 'todo checkbox action',
      Icon: ListTodo,
      apply: (ctx) => ctx.get(commandsCtx).call(toggleTaskListCommand.key),
    },
    {
      id: 'table',
      label: 'Table',
      keywords: 'grid rows columns',
      Icon: Table,
      apply: (ctx) => insertBlock(ctx, createTable(ctx, 3, 3)),
    },
    {
      id: 'image',
      label: 'Image',
      keywords: 'picture photo upload file',
      Icon: Image,
      apply: pickImages,
    },
    alert('note'),
    alert('warning'),
    {
      id: 'code',
      label: 'Code block',
      keywords: 'snippet fence pre',
      Icon: Code2,
      apply: (ctx) =>
        run(ctx, setBlockType(required(ctx.get(editorViewCtx).state.schema.nodes.code_block))),
    },
    {
      id: 'quote',
      label: 'Quote',
      keywords: 'blockquote',
      Icon: Quote,
      apply: (ctx) => ctx.get(commandsCtx).call(toggleBlockquoteCommand.key),
    },
    {
      id: 'divider',
      label: 'Divider',
      keywords: 'line rule hr separator',
      Icon: Minus,
      apply: (ctx) =>
        insertBlock(ctx, required(ctx.get(editorViewCtx).state.schema.nodes.hr).create()),
    },
    heading(4, Heading4),
    alert('tip'),
    alert('important'),
    alert('caution'),
    {
      id: 'details',
      label: 'Collapsible section',
      keywords: 'expand details toggle accordion',
      Icon: ChevronRight,
      apply: wrapInDetails,
    },
  ];
}

function alert(kind: AlertKind): BlockType {
  return {
    id: kind,
    ...ALERT_LOOKS[kind],
    keywords: 'alert callout panel info',
    apply: (ctx) => wrapInAlert(ctx, kind),
  };
}

function heading(level: number, Icon: LucideIcon): BlockType {
  return {
    id: `heading-${level}`,
    label: `Heading ${level}`,
    keywords: `h${level} title`,
    Icon,
    apply: (ctx) =>
      run(
        ctx,
        setBlockType(required(ctx.get(editorViewCtx).state.schema.nodes.heading), { level }),
      ),
  };
}

function toText(ctx: Ctx): void {
  run(ctx, setBlockType(required(ctx.get(editorViewCtx).state.schema.nodes.paragraph)));
}

function run(ctx: Ctx, command: ReturnType<typeof setBlockType>): void {
  const view = ctx.get(editorViewCtx);
  command(view.state, view.dispatch, view);
}

function wrapInAlert(ctx: Ctx, kind: AlertKind): void {
  const view = ctx.get(editorViewCtx);
  const { $from } = view.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name !== 'alert') continue;
    view.dispatch(view.state.tr.setNodeAttribute($from.before(depth), 'kind', kind));
    return;
  }
  run(ctx, wrapIn(required(view.state.schema.nodes.alert), { kind }));
}

function wrapInDetails(ctx: Ctx): void {
  const { state, dispatch } = ctx.get(editorViewCtx);
  const range = state.selection.$from.blockRange(state.selection.$to);
  if (!range) return;
  const { details, details_summary } = state.schema.nodes;
  const body = state.doc.slice(range.start, range.end).content;
  const section = required(details).create(null, [
    required(details_summary).create(),
    ...body.content,
  ]);
  const tr = state.tr.replaceRangeWith(range.start, range.end, section);
  dispatch(tr.setSelection(TextSelection.create(tr.doc, range.start + 2)).scrollIntoView());
}

/** Puts a block in place of the empty paragraph at the cursor, or after the current block. */
function insertBlock(ctx: Ctx, block: Node): void {
  const { state, dispatch } = ctx.get(editorViewCtx);
  const { $from } = state.selection;
  const isEmpty = $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
  const from = $from.depth === 0 ? $from.pos : isEmpty ? $from.before() : $from.after();
  const to = isEmpty ? $from.after() : from;
  const tr = state.tr.replaceWith(from, to, block);
  if (!block.isAtom) {
    dispatch(tr.setSelection(Selection.near(tr.doc.resolve(from + 1))).scrollIntoView());
    return;
  }
  const after = from + block.nodeSize;
  if (!tr.doc.resolve(after).nodeAfter?.isTextblock)
    tr.insert(after, required(state.schema.nodes.paragraph).create());
  dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
}
