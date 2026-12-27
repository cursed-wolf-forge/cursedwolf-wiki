import { expect, test } from 'vitest';
import { parseSummaryHtml, toSummaryHtml } from './summary-html.ts';
import { required } from './required.ts';

test.each([
  'Old plan',
  'A <strong>bold</strong> plan',
  '<em>Dig</em> <code>now</code>',
  'A &amp; B',
])('writes "%s" back exactly', (html) => {
  expect(toSummaryHtml(required(parseSummaryHtml(html)))).toBe(html);
});

test('refuses HTML that the editor cannot write back', () => {
  expect(parseSummaryHtml('<h3 class="x">Plan</h3>')).toBeNull();
});
