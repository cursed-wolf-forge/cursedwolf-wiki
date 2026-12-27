import type { Ctx } from '@milkdown/kit/ctx';
import type { Node, ResolvedPos } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import { commandsCtx } from '@milkdown/kit/core';
import { addRowAfterCommand } from '@milkdown/kit/preset/gfm';
import { type Command, Plugin, TextSelection } from '@milkdown/kit/prose/state';
import { goToNextCell, isInTable } from '@milkdown/kit/prose/tables';
import { moveBlock } from './move-block.ts';
import { required } from './required.ts';

/** The keys of tables, code blocks and collapsible sections, and the way out of the editor. */
export function createEditingKeys(ctx: Ctx, focusToolbar: () => void): Plugin {
  let leaving = false;
  return new Plugin({
    props: {
      handleKeyDown: (view, event) => {
        if (event.key === 'Tab' && leaving) return leaveEditor(view, event);
        if (event.key === 'Shift') return false;
        leaving = event.key === 'Escape';
        if (event.ctrlKey || event.metaKey || event.isComposing) return false;
        if (event.altKey && event.key === 'F10') {
          focusToolbar();
          return true;
        }
        const command = event.altKey ? moveCommandFor(event) : commandFor(ctx, event);
        return command?.(view.state, view.dispatch, view) ?? false;
      },
      handleDOMEvents: {
        blur: () => {
          leaving = false;
          return false;
        },
      },
    },
  });
}

function commandFor(ctx: Ctx, event: KeyboardEvent): Command | null {
  switch (event.key) {
    case 'Tab':
      return event.shiftKey ? tabBack : tabForward(ctx);
    case 'Enter':
      return event.shiftKey ? breakLineInCell : enter;
    case 'Backspace':
      return event.shiftKey ? null : unwrapDetails;
    default:
      return null;
  }
}

function moveCommandFor(event: KeyboardEvent): Command | null {
  if (!event.shiftKey) return null;
  if (event.key === 'ArrowUp') return moveBlock(-1);
  return event.key === 'ArrowDown' ? moveBlock(1) : null;
}

/** Escape and then Tab moves the focus on, where Tab alone indents. */
function leaveEditor(view: EditorView, event: KeyboardEvent): boolean {
  const stops = [
    ...document.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled), select, textarea, [tabindex="0"], [contenteditable="true"]',
    ),
  ].filter((stop) => stop === view.dom || (!view.dom.contains(stop) && stop.checkVisibility()));
  const next = stops[stops.indexOf(view.dom) + (event.shiftKey ? -1 : 1)];
  if (!next) return false;
  next.focus();
  return true;
}

const tabForward =
  (ctx: Ctx): Command =>
  (state, dispatch, view) => {
    if (isInTable(state)) {
      if (goToNextCell(1)(state, dispatch)) return true;
      ctx.get(commandsCtx).call(addRowAfterCommand.key);
      return goToNextCell(1)(required(view).state, dispatch);
    }
    if (!state.selection.$from.parent.type.spec.code) return false;
    dispatch?.(state.tr.insertText('  '));
    return true;
  };

const tabBack: Command = (state, dispatch) => {
  if (isInTable(state)) return goToNextCell(-1)(state, dispatch) || true;
  const { $from } = state.selection;
  if (!$from.parent.type.spec.code) return false;
  const before = $from.parent.textBetween(0, $from.parentOffset);
  const lineStart = $from.start() + before.lastIndexOf('\n') + 1;
  const indent = /^ {1,2}/.exec($from.parent.textContent.slice(lineStart - $from.start()));
  if (indent) dispatch?.(state.tr.delete(lineStart, lineStart + indent[0].length));
  return true;
};

const breakLineInCell: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  const lineBreak = required(state.schema.nodes.html_break).create();
  dispatch?.(state.tr.replaceSelectionWith(lineBreak, false).scrollIntoView());
  return true;
};

const enter: Command = (state, dispatch, view) => {
  if (isInTable(state)) return breakLineInCell(state, dispatch, view);
  const { $from, empty } = state.selection;
  if ($from.parent.type.name === 'details_summary') {
    const bodyStart = $from.after() + 1;
    dispatch?.(
      state.tr.setSelection(TextSelection.near(state.doc.resolve(bodyStart))).scrollIntoView(),
    );
    return true;
  }
  const details = detailsAt($from);
  const isLastLine =
    details !== null &&
    empty &&
    $from.parent.content.size === 0 &&
    $from.depth === details.depth + 1 &&
    $from.index(details.depth) === details.node.childCount - 1 &&
    details.node.childCount > 2;
  if (!isLastLine) return false;

  const tr = state.tr.delete($from.before(), $from.after());
  const after = tr.mapping.map($from.after(details.depth));
  tr.insert(after, required(state.schema.nodes.paragraph).create());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  return true;
};

/** Backspace at the start of an empty summary takes the section away and keeps what is in it. */
const unwrapDetails: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  if (!empty || parent.type.name !== 'details_summary' || parent.content.size > 0) return false;
  const details = required(detailsAt($from));
  const from = $from.before(details.depth);
  const tr = state.tr.replaceWith(
    from,
    from + details.node.nodeSize,
    details.node.content.cut(parent.nodeSize),
  );
  dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(from + 1))).scrollIntoView());
  return true;
};

function detailsAt($pos: ResolvedPos): { node: Node; depth: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--)
    if ($pos.node(depth).type.name === 'details') return { node: $pos.node(depth), depth };
  return null;
}
