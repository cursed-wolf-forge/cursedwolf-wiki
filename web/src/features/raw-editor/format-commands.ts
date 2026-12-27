import type { EditorState, TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

export type Format =
  | { kind: 'wrap'; marker: string }
  | { kind: 'prefix'; prefix: string; pattern: RegExp }
  | { kind: 'block'; text: string; select: string };

export function applyFormat(view: EditorView, format: Format): void {
  view.dispatch(toFormatChange(view.state, format));
  view.focus();
}

/** Adds a format to the selection, or takes it away when it is already there. */
export function toFormatChange(state: EditorState, format: Format): TransactionSpec {
  switch (format.kind) {
    case 'wrap':
      return toWrap(state, format.marker);
    case 'prefix':
      return toPrefix(state, format);
    case 'block':
      return toBlock(state, format);
    default:
      return format satisfies never;
  }
}

function toWrap(state: EditorState, marker: string): TransactionSpec {
  const { from, to } = state.selection.main;
  const size = marker.length;
  const isWrapped =
    from >= size &&
    state.sliceDoc(from - size, from) === marker &&
    state.sliceDoc(to, to + size) === marker;
  if (isWrapped) {
    return {
      changes: [
        { from: from - size, to: from },
        { from: to, to: to + size },
      ],
      userEvent: 'input.format',
    };
  }
  return {
    changes: [
      { from, insert: marker },
      { from: to, insert: marker },
    ],
    selection: { anchor: from + size, head: to + size },
    userEvent: 'input.format',
  };
}

function toPrefix(
  state: EditorState,
  { prefix, pattern }: { prefix: string; pattern: RegExp },
): TransactionSpec {
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(to).number;
  const lines = Array.from({ length: last - first + 1 }, (_, index) =>
    state.doc.line(first + index),
  );
  const texts = lines.filter((line) => line.text.trim() !== '' || lines.length === 1);
  const remove = texts.every((line) => line.text.startsWith(prefix));
  return {
    changes: texts.map((line, index) => {
      const existing = pattern.exec(line.text)?.[0].length ?? 0;
      const insert = remove ? '' : prefix.replace('1.', `${index + 1}.`);
      return { from: line.from, to: line.from + existing, insert };
    }),
    userEvent: 'input.format',
  };
}

function toBlock(
  state: EditorState,
  { text, select }: { text: string; select: string },
): TransactionSpec {
  const line = state.doc.lineAt(state.selection.main.to);
  const isEmpty = line.text.trim() === '';
  const at = line.to;
  const previousEmpty = line.number === 1 || state.doc.line(line.number - 1).text.trim() === '';
  const before = isEmpty ? (previousEmpty ? '' : '\n') : '\n\n';
  const start = at + before.length + text.indexOf(select);
  return {
    changes: { from: at, insert: `${before}${text}\n` },
    selection: { anchor: start, head: start + select.length },
    scrollIntoView: true,
    userEvent: 'input.format',
  };
}
