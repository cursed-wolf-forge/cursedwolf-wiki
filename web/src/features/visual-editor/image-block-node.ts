import type { Image, Root } from 'mdast';
import { $nodeSchema, $remark } from '@milkdown/kit/utils';
import { visit } from 'unist-util-visit';

declare module 'mdast' {
  interface RootContentMap {
    wikiImage: WikiImage;
  }
}

/** An image that is alone in its paragraph. */
type WikiImage = Omit<Image, 'type'> & { type: 'wikiImage' };

export const remarkImageBlock = $remark('wikiImageBlock', () => () => (tree: Root) => {
  visit(tree, 'paragraph', (paragraph, index, parent) => {
    const [image, ...others] = paragraph.children;
    if (image?.type !== 'image' || others.length > 0 || !parent || index === undefined) return;
    parent.children[index] = { ...image, type: 'wikiImage', position: paragraph.position };
  });
});

export const imageBlockSchema = $nodeSchema('image-block', () => ({
  group: 'block',
  atom: true,
  draggable: true,
  isolating: true,
  marks: '',
  attrs: { src: { default: '' }, alt: { default: '' }, title: { default: '' } },
  parseDOM: [
    {
      tag: 'img[data-type="image-block"]',
      getAttrs: (dom) => ({
        src: dom.getAttribute('src') ?? '',
        alt: dom.getAttribute('alt') ?? '',
        title: dom.getAttribute('title') ?? '',
      }),
      priority: 100,
    },
  ],
  toDOM: (node) => ['img', { 'data-type': 'image-block', ...node.attrs }],
  parseMarkdown: {
    match: ({ type }) => type === 'wikiImage',
    runner: (state, node, type) => {
      const { url, alt, title } = node;
      state.addNode(type, { src: url, alt: alt ?? '', title: title ?? '' });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'image-block',
    runner: (state, node) => {
      const { src, alt, title } = node.attrs;
      state.openNode('paragraph');
      state.addNode('image', undefined, undefined, { url: src, alt, title });
      state.closeNode();
    },
  },
}));
