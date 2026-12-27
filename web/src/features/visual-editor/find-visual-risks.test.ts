import { expect, test } from 'vitest';
import { findVisualRisks } from './find-visual-risks.ts';

test('warns about link addresses kept apart from the text', () => {
  expect(findVisualRisks('See [beds].\n\n[beds]: ../beds/README.md\n')).toHaveLength(1);
});

test('warns about link addresses inside a quote', () => {
  expect(findVisualRisks('> See [beds].\n>\n> [beds]: ../beds/README.md\n')).toHaveLength(1);
});

test.each([
  ['an alert', '> [!NOTE]\n> Water early.\n'],
  ['a collapsible section', '<details>\n<summary>Plan</summary>\n\nDig.\n\n</details>\n'],
  ['an HTML table', '<table><tr><td colspan="2">A</td></tr></table>\n'],
  ['a comment', '<!-- later -->\n'],
  ['a footnote', 'Dig.[^1]\n\n[^1]: Deep.\n'],
  ['a sample in code', '```\n[beds]: ../beds/README.md\n```\n'],
])('finds no risk in %s', (_name, markdown) => {
  expect(findVisualRisks(markdown)).toEqual([]);
});
