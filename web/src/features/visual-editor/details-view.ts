import type { NodeViewConstructor } from '@milkdown/kit/prose/view';
import { classNames } from '#ui/class-names.ts';
import styles from './visual-editor.module.css';

/** A collapsible section. It opens in the editor so that nothing is hidden while editing. */
export const createDetailsView: NodeViewConstructor = () => {
  const dom = document.createElement('div');
  dom.className = classNames(styles.details);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.contentEditable = 'false';
  toggle.className = classNames(styles.detailsToggle);
  const contentDOM = document.createElement('div');
  contentDOM.className = classNames(styles.detailsContent);
  dom.append(toggle, contentDOM);

  const setOpen = (open: boolean) => {
    dom.toggleAttribute('data-closed', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.title = open ? 'Collapse section' : 'Expand section';
    toggle.setAttribute('aria-label', toggle.title);
  };
  setOpen(true);
  toggle.addEventListener('mousedown', (event) => event.preventDefault());
  toggle.addEventListener('click', () => setOpen(dom.hasAttribute('data-closed')));

  return {
    dom,
    contentDOM,
    stopEvent: (event) => event.target === toggle,
    ignoreMutation: (mutation) => !contentDOM.contains(mutation.target),
  };
};
