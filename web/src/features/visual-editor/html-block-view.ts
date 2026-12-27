import type { NodeViewConstructor } from '@milkdown/kit/prose/view';
import { classNames } from '#ui/class-names.ts';
import styles from './visual-editor.module.css';

/** Shows HTML as its source text. Nothing in it is run or drawn. */
export const createHtmlBlockView: NodeViewConstructor = (node) => {
  const dom = document.createElement('div');
  dom.className = classNames(styles.html);
  dom.contentEditable = 'false';
  const label = document.createElement('p');
  label.textContent = 'HTML. Switch to Markdown to edit it.';
  const code = document.createElement('pre');
  code.tabIndex = 0;
  code.setAttribute('role', 'region');
  code.setAttribute('aria-label', 'HTML source');
  code.textContent = node.attrs.value;
  dom.append(label, code);
  return { dom, ignoreMutation: () => true };
};
