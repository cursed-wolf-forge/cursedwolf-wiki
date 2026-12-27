import type { NodeViewConstructor } from '@milkdown/kit/prose/view';
import { classNames } from '#ui/class-names.ts';
import styles from './visual-editor.module.css';
import { required } from './required.ts';

/** A code block with a field for its language. */
export const createCodeBlockView: NodeViewConstructor = (initial, view, getPos) => {
  let node = initial;
  const dom = document.createElement('div');
  dom.className = classNames(styles.code);
  const label = document.createElement('label');
  label.contentEditable = 'false';
  label.textContent = 'Language (optional)';
  const input = document.createElement('input');
  input.type = 'text';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.setAttribute('autocapitalize', 'off');
  input.value = node.attrs.language;
  label.append(input);
  const pre = document.createElement('pre');
  pre.spellcheck = false;
  const contentDOM = document.createElement('code');
  pre.append(contentDOM);
  dom.append(label, pre);

  input.addEventListener('input', () => {
    // A space or a backtick would end the language in the Markdown.
    const language = input.value.replace(/[\s`]/g, '');
    if (language !== input.value) input.value = language;
    view.dispatch(view.state.tr.setNodeAttribute(required(getPos()), 'language', language));
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      view.focus();
    }
  });

  return {
    dom,
    contentDOM,
    update: (next) => {
      if (next.type !== node.type) return false;
      node = next;
      if (input.value !== node.attrs.language) input.value = node.attrs.language;
      return true;
    },
    stopEvent: (event) => label.contains(event.target as HTMLElement),
    ignoreMutation: (mutation) => !contentDOM.contains(mutation.target),
  };
};
