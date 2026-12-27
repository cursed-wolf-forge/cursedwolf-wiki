import { editorViewCtx } from '@milkdown/kit/core';
import { expect, test } from 'vitest';
import { createWikiEditor } from './create-wiki-editor.ts';
import { writeMarkdown } from './write-markdown.ts';
import { required } from './required.ts';

async function editText(source: string, find: string, insert: string): Promise<string> {
  const root = document.body.appendChild(document.createElement('div'));
  const editor = createWikiEditor({ root, source });
  await editor.create();
  const view = editor.ctx.get(editorViewCtx);
  let at = -1;
  view.state.doc.descendants((node, pos) => {
    const index = node.isText ? required(node.text).indexOf(find) : -1;
    if (at < 0 && index >= 0) at = pos + index + find.length;
  });
  if (at < 0) throw new Error(`"${find}" is not in the document`);
  view.dispatch(view.state.tr.insertText(insert, at));
  const written = writeMarkdown(editor.ctx, source);
  await editor.destroy();
  root.remove();
  return written;
}

test('an edit leaves unusual formatting in other blocks as it was', async () => {
  const source =
    'Water now.\n\n* star\n* list\n\n| Tea  | Cost |\n|:-----|-----:|\n| Mint | 2    |\n';
  expect(await editText(source, 'Water', ' them')).toBe(source.replace('Water', 'Water them'));
});

test('an edited table keeps the text of its other rows', async () => {
  const source = '| Tea  | Cost |\n| ---- | ---- |\n| Mint | 2    |\n| Sage | 3    |\n';
  const written = await editText(source, 'Mint', ' leaf');
  expect(written).toContain('| Sage | 3    |');
  expect(written).toContain('Mint leaf');
});

test.each(['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'])(
  'an edited %s alert keeps its marker',
  async (kind) => {
    const source = `> [!${kind}]\n> Water early.\n`;
    expect(await editText(source, 'early', ' today')).toBe(`> [!${kind}]\n> Water early today.\n`);
  },
);

test('text in a collapsible section can be edited', async () => {
  const source = '<details>\n<summary>Old plan</summary>\n\nDig a bed.\n\n</details>\n\nEnd.\n';
  expect(await editText(source, 'a bed', ' here')).toBe(source.replace('a bed', 'a bed here'));
});

test.each(['Salt &amp; pepper', 'Salt & pepper', '<b>Salt</b> &#38; pepper'])(
  'editing inside a collapsible section leaves its title "%s" as it was',
  async (title) => {
    const source = `<details>\n<summary>${title}</summary>\n\nDig a bed.\n\n</details>\n`;
    expect(await editText(source, 'a bed', ' here')).toBe(source.replace('a bed', 'a bed here'));
  },
);

test('the title of a collapsible section can be edited', async () => {
  const source = '<details>\n<summary>Old plan</summary>\n\nDig a bed.\n\n</details>\n';
  expect(await editText(source, 'Old plan', ' B')).toBe(source.replace('Old plan', 'Old plan B'));
});

test('line breaks in table cells stay as they are', async () => {
  const source = '| Tea |\n| - |\n| Mint<br>leaf |\n';
  expect(await editText(source, 'Mint', 's')).toBe('| Tea |\n| - |\n| Mints<br>leaf |\n');
});

test('other HTML is kept and is not run', async () => {
  const source = 'Start.\n\n<div onclick="x()">\n<b>Hi</b>\n</div>\n';
  expect(await editText(source, 'Start', 'ed')).toBe(source.replace('Start', 'Started'));
});
