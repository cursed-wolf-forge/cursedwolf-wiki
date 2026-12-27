import type { EditorView } from '@milkdown/kit/prose/view';
import { type EditorState, NodeSelection, Plugin, PluginKey } from '@milkdown/kit/prose/state';

/** `writing` is open with the cursor in the alt text. */
type ImageOptionsState = 'closed' | 'open' | 'writing';

const key = new PluginKey<ImageOptionsState>('IMAGE_OPTIONS');

export function readImageOptions(state: EditorState): ImageOptionsState {
  return key.getState(state) ?? 'closed';
}

/** Selects the image at `pos` and shows its options. */
export function openImageOptions(view: EditorView, pos: number, as: 'open' | 'writing'): void {
  const { tr, doc } = view.state;
  view.dispatch(tr.setSelection(NodeSelection.create(doc, pos)).setMeta(key, as));
}

export function closeImageOptions(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(key, 'closed'));
  view.focus();
}

export function setImageAlt(view: EditorView, pos: number, alt: string): void {
  const tr = view.state.tr.setNodeAttribute(pos, 'alt', alt);
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)).setMeta(key, 'writing'));
}

/** The options open on a click or Space, not whenever the cursor passes over an image. */
export function createImageOptionsPlugin(): Plugin {
  return new Plugin<ImageOptionsState>({
    key,
    state: {
      init: () => 'closed',
      apply: (tr, current) => {
        const wanted = tr.getMeta(key) as ImageOptionsState | undefined;
        return wanted ?? (tr.selectionSet || tr.docChanged ? 'closed' : current);
      },
    },
    props: {
      handleKeyDown: (view, event) => {
        const { selection } = view.state;
        const isImage =
          selection instanceof NodeSelection && selection.node.type.name.startsWith('image');
        if (event.key === 'Escape' && readImageOptions(view.state) !== 'closed') {
          closeImageOptions(view);
          return true;
        }
        // Otherwise a space would replace the image.
        if (event.key !== ' ' || !isImage) return false;
        event.preventDefault();
        openImageOptions(view, selection.from, 'writing');
        return true;
      },
    },
  });
}
