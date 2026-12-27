import type { Node } from '@milkdown/kit/prose/model';
import type { EditorState, Transaction } from '@milkdown/kit/prose/state';

import { editorViewCtx, parserCtx, serializerCtx } from '@milkdown/kit/core';

import { createWikiEditor } from '../create-wiki-editor.ts';
import type { Block } from '../split-blocks.ts';

import { splitBlocks } from '../split-blocks.ts';
import { writeMarkdown } from '../write-markdown.ts';
import { required } from '../required.ts';

export type Failure = { block: number; type: string; edit: string; reason: string; line: number };
export type PageResult = {
  blocks: number;
  edits: number;
  failures: Failure[];
  /** Deletions that put two lists side by side. Markdown needs a new marker for one of them. */
  joinedLists: number;
  /** Lines of an edited block, other than the one typed in, that were written differently. */
  reformatted: { block: number; type: string; lines: number }[];
};

type Edit = { name: string; run: (state: EditorState) => Transaction; typed: boolean };

const MARK = 'Zq';

/** Edits every block of a page in turn and checks that no other block changes. */
export async function checkPage(source: string): Promise<PageResult> {
  const root = required(document.querySelector<HTMLElement>('#root'));
  const editor = createWikiEditor({ root, source });
  await editor.create();
  const { ctx } = editor;
  const view = ctx.get(editorViewCtx);
  const loaded = view.state;
  const result: PageResult = { blocks: 0, edits: 0, failures: [], joinedLists: 0, reformatted: [] };

  const write = () => writeMarkdown(ctx, source);
  const normalise = (doc: Node) => ctx.get(serializerCtx)(doc);

  try {
    if (write() !== source) fail(-1, 'page', 'load', 'an unedited page changed');

    const expected = splitBlocks(source);
    const written = expected.filter(({ type }) => type !== 'definition');
    result.blocks = expected.length;
    const nodes = blocksOf(loaded.doc);
    if (nodes.length !== written.length) {
      fail(-1, 'page', 'load', `editor has ${nodes.length} blocks, source has ${written.length}`);
      return result;
    }

    nodes.forEach(({ node, pos }, index) => {
      const block = required(written[index]);
      for (const edit of editsFor(node, pos)) {
        result.edits++;
        view.updateState(loaded);
        try {
          view.dispatch(edit.run(view.state));
          const output = write();
          const reason = edit.typed
            ? typedEditProblem(source, output, block)
            : structuralEditProblem(written, output, index);
          const besideLists =
            written[index - 1]?.type === 'list' && written[index + 1]?.type === 'list';
          if (reason && edit.name === 'delete' && besideLists) result.joinedLists++;
          else if (reason) fail(index, block.type, edit.name, reason);
          else if (!readsBack(output)) {
            fail(index, block.type, edit.name, 'the edited page reads back differently');
          } else if (edit.typed) countReformatted(index, block, output);
        } catch (error) {
          fail(index, block.type, edit.name, `threw ${String(error)}`);
        }
      }
    });
    return result;
  } finally {
    await editor.destroy();
    root.replaceChildren();
  }

  function fail(block: number, type: string, edit: string, reason: string): void {
    const from = splitBlocks(source)[block]?.from ?? 0;
    const line = source.slice(0, from).split('\n').length;
    result.failures.push({ block, type, edit, reason, line });
  }

  function readsBack(output: string): boolean {
    const parsed = ctx.get(parserCtx)(output);
    const { doc } = view.state;
    return normalise(parsed) === normalise(doc) && textOf(parsed) === textOf(doc);
  }

  function countReformatted(index: number, block: Block, output: string) {
    const before = block.text.split('\n');
    const { from, to } = block;
    const after = output.slice(from, output.length - (source.length - to)).split('\n');
    const known = new Set(before);
    const lines = after.filter((line) => !line.includes(MARK) && !known.has(line)).length;
    if (lines > 0) result.reformatted.push({ block: index, type: block.type, lines });
  }
}

function textOf(node: Node): string {
  return node.textBetween(0, node.content.size, '\n', '\uFFFC').replace(/\s+/g, '');
}

function blocksOf(doc: Node): { node: Node; pos: number }[] {
  const blocks: { node: Node; pos: number }[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name !== 'paragraph' || node.content.size > 0) blocks.push({ node, pos });
  });
  return blocks;
}

function editsFor(node: Node, pos: number): Edit[] {
  const edits: Edit[] = [];
  const type = (at: number, name: string) =>
    edits.push({ name, typed: true, run: (state) => state.tr.insertText(MARK, at) });

  const textblocks: { from: number; size: number }[] = [];
  const visit = (child: Node, at: number) => {
    if (child.isTextblock) textblocks.push({ from: at + 1, size: child.content.size });
  };
  visit(node, pos);
  node.descendants((child, offset) => visit(child, pos + 1 + offset));

  for (const { from, size } of textblocks) type(from + Math.floor(size / 2), 'type in the middle');
  if (textblocks.length > 0) {
    type(required(textblocks[0]).from, 'type at the start');
    const last = required(textblocks.at(-1));
    type(last.from + last.size, 'type at the end');
  }
  if (node.type.name === 'image-block') {
    edits.push({
      name: 'change alt text',
      typed: true,
      run: (state) => state.tr.setNodeAttribute(pos, 'alt', MARK),
    });
  }
  if (node.type.name === 'html_block') {
    edits.push({
      name: 'change HTML',
      typed: true,
      run: (state) => state.tr.setNodeAttribute(pos, 'value', `<p>${MARK}</p>`),
    });
  }
  edits.push(
    { name: 'delete', typed: false, run: (state) => state.tr.delete(pos, pos + node.nodeSize) },
    {
      name: 'add a paragraph after',
      typed: false,
      run: (state) =>
        state.tr.insert(
          pos + node.nodeSize,
          required(state.schema.nodes.paragraph).create(null, state.schema.text(MARK)),
        ),
    },
  );
  return edits;
}

function typedEditProblem(
  source: string,
  output: string,
  { from, to }: { from: number; to: number },
): string | null {
  if (!output.startsWith(source.slice(0, from))) return 'text before the block changed';
  if (!output.endsWith(source.slice(to))) return 'text after the block changed';
  const edited = output.slice(from, output.length - (source.length - to));
  return edited.includes(MARK) ? null : 'the edit is missing';
}

function structuralEditProblem(
  blocks: { text: string }[],
  output: string,
  edited: number,
): string | null {
  const kept = blocks.filter((_, index) => index !== edited).map(({ text }) => text);
  const after = splitBlocks(output).map(({ text }) => text);
  let at = 0;
  for (const text of after) if (text === kept[at]) at++;
  return at === kept.length ? null : 'another block changed';
}

declare global {
  interface Window {
    checkPage?: typeof checkPage;
  }
}
window.checkPage = checkPage;
