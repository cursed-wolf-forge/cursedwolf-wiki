import { expect, test } from 'vitest';
import { parseSummaryHtml, toSummaryHtml } from './summary-html.ts';
import { required } from './required.ts';

test.each(['Old plan', 'A <strong>bold</strong> plan', '<em>Dig</em> <code>now</code>'])(
  'writes "%s" back exactly',
  (html) => {
    expect(toSummaryHtml(required(parseSummaryHtml(html)))).toBe(html);
  },
);

test.each(['A &amp; B', 'A & B', 'Use &amp;lt; here', '1 &lt; 2'])(
  'what it writes for "%s" reads the same',
  (html) => {
    const runs = required(parseSummaryHtml(html));
    expect(parseSummaryHtml(toSummaryHtml(runs))).toEqual(runs);
  },
);

test('refuses HTML that the editor cannot write back', () => {
  expect(parseSummaryHtml('<h3 class="x">Plan</h3>')).toBeNull();
});
