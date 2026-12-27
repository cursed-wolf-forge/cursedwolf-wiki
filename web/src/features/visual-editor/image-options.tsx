import type { EditorView } from '@milkdown/kit/prose/view';
import { NodeSelection } from '@milkdown/kit/prose/state';
import { Trash2 } from 'lucide-react';
import { useId } from 'react';
import { IconButton } from '#ui/button.tsx';
import { usePopoverPosition } from './use-popover-position.ts';
import styles from './visual-editor.module.css';

/** The alt text of the selected image. */
export function ImageOptions({ view }: { view: EditorView }) {
  const id = useId();
  const { selection } = view.state;
  const { from } = selection;
  const ref = usePopoverPosition(() => {
    const image = view.nodeDOM(from) as HTMLElement;
    return image.getBoundingClientRect();
  });
  if (!(selection instanceof NodeSelection)) return null;

  return (
    <div ref={ref} popover="manual" className={styles.imageOptions}>
      <label htmlFor={id} className={styles.fieldLabel}>
        Alt text, for people who can't see the image
      </label>
      <div className={styles.field}>
        <input
          id={id}
          type="text"
          autoComplete="off"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' && event.key !== 'Enter') return;
            event.preventDefault();
            view.focus();
          }}
          value={selection.node.attrs.alt ?? ''}
          onChange={(event) => {
            const tr = view.state.tr.setNodeAttribute(from, 'alt', event.target.value);
            view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, from)));
          }}
        />
        <IconButton
          label="Remove image"
          onClick={() => {
            view.dispatch(view.state.tr.deleteSelection());
            view.focus();
          }}
        >
          <Trash2 size={16} aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
