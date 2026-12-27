import type { EditorState } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';

const key = new PluginKey<boolean>('LINK_EDITOR');

export function isLinkEditorOpen(state: EditorState): boolean {
  return key.getState(state) ?? false;
}

export function setLinkEditorOpen(view: EditorView, open: boolean): void {
  view.dispatch(view.state.tr.setMeta(key, open));
}

/** Opens the link box on Ctrl or Cmd and K, and marks the text it is for while it has the focus. */
export function createLinkEditorPlugin(): Plugin {
  return new Plugin<boolean>({
    key,
    state: {
      init: () => false,
      apply: (tr, open) => {
        const wanted = tr.getMeta(key) as boolean | undefined;
        return wanted ?? (open && !tr.selectionSet && !tr.docChanged);
      },
    },
    props: {
      decorations: (state) => {
        const { from, to, empty } = state.selection;
        if (!isLinkEditorOpen(state) || empty) return null;
        return DecorationSet.create(state.doc, [
          Decoration.inline(from, to, { 'data-linking': '' }),
        ]);
      },
      handleKeyDown: (view, event) => {
        if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return false;
        if (event.shiftKey || event.altKey || view.state.selection.empty) return false;
        event.stopPropagation();
        setLinkEditorOpen(view, true);
        return true;
      },
    },
  });
}
