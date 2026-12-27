import type { EditorView } from '@codemirror/view';

type Mark = { line: number; top: number };

/** Keeps the editor and the preview at the same place, by the source line each block came from. */
export function linkScrolling(view: EditorView, preview: HTMLElement): () => void {
  let driver: 'editor' | 'preview' = 'editor';
  let frame = 0;

  const follow = (from: 'editor' | 'preview') => () => {
    if (driver !== from) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const marks = listMarks(preview);
      if (from === 'editor') preview.scrollTop = toTop(marks, readEditorLine(view));
      else scrollEditor(view, toLine(marks, preview.scrollTop));
    });
  };
  const lead = (side: 'editor' | 'preview') => () => {
    driver = side;
  };

  const editor = view.scrollDOM;
  const listeners = [
    [editor, 'scroll', follow('editor')],
    [preview, 'scroll', follow('preview')],
    ...(['wheel', 'pointerdown', 'touchstart', 'keydown', 'focusin'] as const).flatMap(
      (name) =>
        [
          [editor, name, lead('editor')],
          [preview, name, lead('preview')],
        ] as const,
    ),
  ] as const;
  for (const [target, name, listener] of listeners) {
    target.addEventListener(name, listener, { passive: true });
  }
  return () => {
    cancelAnimationFrame(frame);
    for (const [target, name, listener] of listeners) target.removeEventListener(name, listener);
  };
}

/** The line at the top of the editor, with how far it has scrolled past as a fraction. */
function readEditorLine(view: EditorView): number {
  const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
  const passed = (view.scrollDOM.scrollTop - block.top) / Math.max(1, block.height);
  return view.state.doc.lineAt(block.from).number + Math.min(1, Math.max(0, passed));
}

/** The first line that shows in full, past the gap the editor opens with above it. */
export function readTopLine(view: EditorView): number {
  const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop + 17);
  return view.state.doc.lineAt(block.from).number;
}

export function toTop(marks: Mark[], line: number): number {
  const index = marks.findLastIndex((mark) => mark.line <= line);
  const from = marks[index];
  const to = marks[index + 1];
  if (from === undefined) return 0;
  if (to === undefined) return from.top;
  return from.top + ((line - from.line) / (to.line - from.line)) * (to.top - from.top);
}

export function toLine(marks: Mark[], top: number): number {
  const index = marks.findLastIndex((mark) => mark.top <= top);
  const from = marks[index];
  const to = marks[index + 1];
  if (from === undefined) return 1;
  if (to === undefined || to.top === from.top) return from.line;
  return from.line + ((top - from.top) / (to.top - from.top)) * (to.line - from.line);
}

function scrollEditor(view: EditorView, line: number): void {
  const number = Math.min(view.state.doc.lines, Math.max(1, Math.floor(line)));
  const block = view.lineBlockAt(view.state.doc.line(number).from);
  view.scrollDOM.scrollTop = block.top + (line - number) * block.height;
}

function listMarks(preview: HTMLElement): Mark[] {
  const origin = preview.getBoundingClientRect().top - preview.scrollTop;
  const marks: Mark[] = [{ line: 1, top: 0 }];
  for (const block of preview.querySelectorAll<HTMLElement>('[data-line]')) {
    const line = Number(block.dataset.line);
    const last = marks.at(-1);
    if (last !== undefined && line <= last.line) continue;
    marks.push({ line, top: Math.max(0, block.getBoundingClientRect().top - origin - 16) });
  }
  return marks;
}
