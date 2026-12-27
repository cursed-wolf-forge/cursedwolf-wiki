import { $nodeSchema } from '@milkdown/kit/utils';

import { ALERT_KINDS, type AlertKind } from '../markdown/alerts.ts';
import { withoutEmptyParagraphs } from './without-empty-paragraphs.ts';
import { required } from './required.ts';

/** A GitHub alert, `> [!NOTE]`. */
export const alertSchema = $nodeSchema('alert', () => ({
  content: 'block+',
  group: 'block',
  defining: true,
  attrs: {
    kind: { default: 'note', validate: isAlertKind },
    gap: { default: false, validate: 'boolean' },
  },
  parseDOM: [
    {
      tag: 'div[data-alert]',
      getAttrs: (dom) => {
        const kind = dom.dataset.alert;
        return isAlertKind(kind) ? { kind } : false;
      },
    },
  ],
  toDOM: (node) => ['div', { 'data-alert': node.attrs.kind }, 0],
  parseMarkdown: {
    match: ({ type }) => type === 'wikiAlert',
    runner: (state, node, type) => {
      state.openNode(type, { kind: node.kind, gap: node.gap });
      if (node.children?.length) state.next(node.children);
      else state.addNode(required(state.schema.nodes.paragraph));
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'alert',
    runner: (state, node) => {
      state.openNode('wikiAlert', undefined, { kind: node.attrs.kind, gap: node.attrs.gap });
      state.next(withoutEmptyParagraphs(node.content));
      state.closeNode();
    },
  },
}));

function isAlertKind(value: unknown): value is AlertKind {
  return ALERT_KINDS.includes(value as AlertKind);
}
