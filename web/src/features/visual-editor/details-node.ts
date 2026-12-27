import type { Mark, Node } from '@milkdown/kit/prose/model';

import { $nodeSchema } from '@milkdown/kit/utils';

import type { SummaryMark, SummaryRun } from './summary-html.ts';

import { parseSummaryHtml, toSummaryHtml } from './summary-html.ts';
import { withoutEmptyParagraphs } from './without-empty-paragraphs.ts';
import { required } from './required.ts';

/** A collapsible `<details>` section. Its HTML tags are kept as they were written. */
export const detailsSchema = $nodeSchema('details', () => ({
  content: 'details_summary block+',
  group: 'block',
  defining: true,
  isolating: true,
  attrs: {
    before: { default: '<details>\n<summary>', validate: 'string' },
    after: { default: '</summary>', validate: 'string' },
  },
  parseDOM: [{ tag: 'details' }],
  toDOM: () => ['details', { open: '' }, 0],
  parseMarkdown: {
    match: ({ type }) => type === 'wikiDetails',
    runner: (state, node, type) => {
      const html = node.summary as string;
      state.openNode(type, { before: node.before, after: node.after });
      state.openNode(required(state.schema.nodes.details_summary), { html });
      for (const { text, marks } of parseSummaryHtml(html) ?? []) {
        const types = marks.map((mark) => required(state.schema.marks[mark]));
        types.forEach((mark) => state.openMark(mark));
        state.addText(text);
        types.forEach((mark) => state.closeMark(mark));
      }
      state.closeNode();
      if (node.children?.length) state.next(node.children);
      else state.addNode(required(state.schema.nodes.paragraph));
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'details',
    runner: (state, node) => {
      const summary = required(node.firstChild);
      state.openNode('wikiDetails', undefined, {
        before: node.attrs.before,
        summary: writeSummary(summary),
        after: node.attrs.after,
      });
      state.next(withoutEmptyParagraphs(node.content.cut(summary.nodeSize)));
      state.closeNode();
    },
  },
}));

/** The always visible line of a `<details>` section. */
export const detailsSummarySchema = $nodeSchema('details_summary', () => ({
  content: 'text*',
  marks: 'strong emphasis inlineCode',
  defining: true,
  attrs: { html: { default: '', validate: 'string' } },
  parseDOM: [{ tag: 'summary' }],
  toDOM: () => ['summary', 0],
  parseMarkdown: { match: () => false, runner: () => {} },
  toMarkdown: {
    match: (node) => node.type.name === 'details_summary',
    runner: (state, node) => {
      state.next(node.content);
    },
  },
}));

/** An untouched summary is written with the exact HTML it had. */
function writeSummary(summary: Node): string {
  const original = summary.attrs.html as string;
  const runs: SummaryRun[] = [];
  summary.forEach((child) => runs.push({ text: child.text ?? '', marks: markNames(child.marks) }));
  const html = toSummaryHtml(runs);
  return html === toSummaryHtml(parseSummaryHtml(original) ?? []) ? original : html;
}

function markNames(marks: readonly Mark[]): SummaryMark[] {
  return marks.map((mark) => mark.type.name as SummaryMark);
}
