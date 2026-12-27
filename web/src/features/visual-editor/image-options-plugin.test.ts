import { editorViewCtx } from '@milkdown/kit/core';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { expect, test } from 'vitest';
import { createWikiEditor } from './create-wiki-editor.ts';
import {
  closeImageOptions,
  createImageOptionsPlugin,
  openImageOptions,
  readImageOptions,
  setImageAlt,
} from './image-options-plugin.ts';

test('selecting an image does not open its options, and typing alt text keeps them open', async () => {
  const root = document.body.appendChild(document.createElement('div'));
  const editor = createWikiEditor({ root, source: '![](_files/a.png)\n\nText.\n' });
  await editor.create();
  const view = editor.ctx.get(editorViewCtx);
  view.updateState(view.state.reconfigure({ plugins: [createImageOptionsPlugin()] }));

  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));
  expect(readImageOptions(view.state)).toBe('closed');
  openImageOptions(view, 0, 'writing');
  setImageAlt(view, 0, 'Loaf');
  expect(readImageOptions(view.state)).toBe('writing');
  expect(view.state.doc.firstChild?.attrs.alt).toBe('Loaf');
  closeImageOptions(view);
  expect(readImageOptions(view.state)).toBe('closed');

  openImageOptions(view, 0, 'open');
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
  expect(readImageOptions(view.state)).toBe('closed');
  await editor.destroy();
  root.remove();
});
