import type { NodeViewConstructor } from '@milkdown/kit/prose/view';
import { classNames } from '#ui/class-names.ts';
import { openImageOptions } from './image-options-plugin.ts';
import styles from './visual-editor.module.css';
import { required } from './required.ts';

/** Draws an image from the address the app serves it at. The document keeps the Markdown address. */
export function createImageView(resolveUrl: (markdownUrl: string) => string): NodeViewConstructor {
  return (initial, view, getPos) => {
    let node = initial;
    const dom = document.createElement(node.isInline ? 'span' : 'div');
    dom.className = classNames(node.isInline ? styles.inlineImage : styles.blockImage);
    const image = document.createElement('img');
    image.draggable = false;
    const missing = document.createElement('span');
    missing.className = classNames(styles.missingImage);
    const addAlt = document.createElement('button');
    addAlt.type = 'button';
    addAlt.className = classNames(styles.addAlt);
    addAlt.textContent = 'Add alt text';
    addAlt.addEventListener('click', () => openImageOptions(view, required(getPos()), 'writing'));
    image.addEventListener('click', () => openImageOptions(view, required(getPos()), 'open'));
    missing.addEventListener('click', () => openImageOptions(view, required(getPos()), 'open'));

    const draw = () => {
      const { src, alt } = node.attrs;
      image.src = resolveUrl(src);
      image.alt = alt ?? '';
      missing.textContent = `Image not found: ${alt || src}`;
      dom.replaceChildren(image, ...(alt || node.isInline ? [] : [addAlt]));
    };
    image.addEventListener('error', () => dom.replaceChildren(missing));
    draw();

    return {
      dom,
      update: (next) => {
        if (next.type !== node.type) return false;
        const changed = !next.sameMarkup(node);
        node = next;
        if (changed) draw();
        return true;
      },
      stopEvent: (event) => event.target === addAlt,
      ignoreMutation: () => true,
    };
  };
}
