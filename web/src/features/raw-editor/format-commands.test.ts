import { EditorSelection, EditorState } from '@codemirror/state';
import { expect, test } from 'vitest';
import { type Format, toFormatChange } from './format-commands.ts';

test.each<[string, Format, string]>([
  ['a [word] b', { kind: 'wrap', marker: '**' }, 'a **[word]** b'],
  ['a **[word]** b', { kind: 'wrap', marker: '**' }, 'a [word] b'],
  ['[one\ntwo]', { kind: 'prefix', prefix: '- ', pattern: /^- / }, '- [one\n- two]'],
  ['- [one\n- two]', { kind: 'prefix', prefix: '- ', pattern: /^- / }, '[one\ntwo]'],
  ['[one\ntwo]', { kind: 'prefix', prefix: '1. ', pattern: /^\d+\. / }, '1. [one\n2. two]'],
  ['[]Title', { kind: 'prefix', prefix: '## ', pattern: /^#+ / }, '## []Title'],
  ['### [Title]', { kind: 'prefix', prefix: '## ', pattern: /^#+ / }, '## [Title]'],
  ['## [Title]', { kind: 'prefix', prefix: '', pattern: /^#+ / }, '[Title]'],
  ['text[]', { kind: 'block', text: '---', select: '' }, 'text\n\n---\n[]'],
  ['text[]', { kind: 'block', text: '| A |', select: 'A' }, 'text\n\n| [A] |\n'],
])('%j becomes %j', (before, format, after) => {
  const from = before.indexOf('[');
  const to = before.indexOf(']') - 1;
  const state = EditorState.create({
    doc: before.replace(/[[\]]/g, ''),
    selection: EditorSelection.single(from, to),
  });
  const next = state.update(toFormatChange(state, format)).state;
  const { main } = next.selection;
  const text = next.doc.toString();
  const shown = `${text.slice(0, main.from)}[${text.slice(main.from, main.to)}]${text.slice(main.to)}`;
  expect(shown).toBe(after);
});
