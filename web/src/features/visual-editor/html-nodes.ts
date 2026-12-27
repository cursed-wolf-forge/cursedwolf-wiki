import { $nodeSchema } from '@milkdown/kit/utils';

/** Block HTML with no node of its own. It is shown as source text and never run. */
export const htmlBlockSchema = $nodeSchema('html_block', () => ({
  atom: true,
  group: 'block',
  isolating: true,
  marks: '',
  attrs: { value: { default: '', validate: 'string' } },
  parseDOM: [
    { tag: 'pre[data-html-block]', getAttrs: (dom) => ({ value: dom.textContent ?? '' }) },
  ],
  toDOM: (node) => ['pre', { 'data-html-block': '' }, node.attrs.value],
  parseMarkdown: {
    match: ({ type }) => type === 'wikiHtml',
    runner: (state, node, type) => {
      state.addNode(type, { value: node.value });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'html_block',
    runner: (state, node) => {
      state.addNode('wikiHtml', undefined, node.attrs.value);
    },
  },
}));

/** A `<br>` tag, the only line break a table cell can hold. */
export const htmlBreakSchema = $nodeSchema('html_break', () => ({
  inline: true,
  group: 'inline',
  selectable: false,
  attrs: { value: { default: '<br>', validate: 'string' } },
  parseDOM: [
    {
      tag: 'br[data-html-break]',
      priority: 60,
      getAttrs: (dom) => ({ value: dom.dataset.htmlBreak || '<br>' }),
    },
  ],
  toDOM: (node) => ['br', { 'data-html-break': node.attrs.value }],
  leafText: () => '\n',
  parseMarkdown: {
    match: ({ type }) => type === 'wikiBreak',
    runner: (state, node, type) => {
      state.addNode(type, { value: node.value });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'html_break',
    runner: (state, node) => {
      state.addNode('wikiBreak', undefined, node.attrs.value);
    },
  },
}));
