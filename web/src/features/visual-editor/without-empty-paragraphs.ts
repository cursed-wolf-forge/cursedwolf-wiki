import type { Node } from '@milkdown/kit/prose/model';

import { Fragment } from '@milkdown/kit/prose/model';

/** Markdown has no empty paragraph, so one is a place to type and is not written. */
export function withoutEmptyParagraphs(content: Fragment): Fragment {
  const kept: Node[] = [];
  content.forEach((node) => {
    if (node.type.name !== 'paragraph' || node.content.size > 0) kept.push(node);
  });
  return kept.length === content.childCount ? content : Fragment.from(kept);
}
