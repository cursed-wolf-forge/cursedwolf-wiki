import type { EditorState } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { BlockType } from './block-types.ts';
import { toOptionId } from './option-list.tsx';
import { required } from './required.ts';

export type SlashMenuState = {
  /** Where the slash is. */
  from: number;
  query: string;
  matches: BlockType[];
  active: number;
};

type PluginState = { open: SlashMenuState | null; dismissedAt: number | null };
type Meta = { active: number } | 'dismiss';

export const SLASH_MENU_ID = 'slash-menu';
const key = new PluginKey<PluginState>('SLASH_MENU');

export function getSlashMenu(state: EditorState): SlashMenuState | null {
  return key.getState(state)?.open ?? null;
}

export function setActiveItem(view: EditorView, active: number): void {
  view.dispatch(view.state.tr.setMeta(key, { active } satisfies Meta));
}

/** Follows what is typed after a slash and handles the menu's keys. */
export function createSlashMenuPlugin(types: BlockType[], choose: (type: BlockType) => void) {
  return new Plugin<PluginState>({
    key,
    state: {
      init: () => ({ open: null, dismissedAt: null }),
      apply: (tr, previous, _old, state) => {
        const meta = tr.getMeta(key) as Meta | undefined;
        const typed = findSlash(state);
        if (!typed) return { open: null, dismissedAt: null };
        if (meta === 'dismiss') return { open: null, dismissedAt: typed.from };
        if (previous.dismissedAt === typed.from) return previous;
        if (!previous.open && !tr.docChanged) return previous;

        const matches = findMatches(types, typed.query);
        if (matches.length === 0 && typed.query.includes(' '))
          return { open: null, dismissedAt: typed.from };
        const same = previous.open?.query === typed.query;
        const active = meta?.active ?? (same ? required(previous.open).active : 0);
        return { open: { ...typed, matches, active }, dismissedAt: null };
      },
    },
    props: {
      decorations: (state) => {
        const { $from, empty } = state.selection;
        const isBlank = $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
        if (!empty || !isBlank || $from.depth > 2 || $from.node(1).type.spec.tableRole) return null;
        const hint = { 'data-placeholder': 'Type / to insert' };
        return DecorationSet.create(state.doc, [
          Decoration.node($from.before(), $from.after(), hint),
        ]);
      },
      attributes: (state): Record<string, string> => {
        const open = getSlashMenu(state);
        return open
          ? {
              'aria-controls': SLASH_MENU_ID,
              'aria-activedescendant': toOptionId(SLASH_MENU_ID, open.active),
            }
          : {};
      },
      handleKeyDown: (view, event) => {
        const open = getSlashMenu(view.state);
        if (!open || event.isComposing) return false;
        const { matches, active } = open;
        switch (event.key) {
          case 'ArrowDown':
          case 'ArrowUp': {
            if (matches.length === 0) return false;
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActiveItem(view, (active + step + matches.length) % matches.length);
            return true;
          }
          case 'Enter':
          case 'Tab':
            if (!matches[active]) return false;
            choose(matches[active]);
            return true;
          case 'Escape':
            view.dispatch(view.state.tr.setMeta(key, 'dismiss' satisfies Meta));
            return true;
          default:
            return false;
        }
      },
      handleDOMEvents: {
        blur: (view) => {
          if (getSlashMenu(view.state))
            view.dispatch(view.state.tr.setMeta(key, 'dismiss' satisfies Meta));
          return false;
        },
      },
    },
  });
}

function findSlash(state: EditorState): { from: number; query: string } | null {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return null;
  if ($from.parent.type.spec.code || $from.parent.type.name === 'details_summary') return null;
  for (let depth = $from.depth; depth > 0; depth--)
    if ($from.node(depth).type.spec.tableRole) return null;

  const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\uFFFC');
  const match = /(?:^|\s)\/([^/\n]{0,24})$/.exec(before);
  return match
    ? { from: $from.pos - required(match[1]).length - 1, query: required(match[1]) }
    : null;
}

function findMatches(types: BlockType[], query: string): BlockType[] {
  const wanted = query.trim().toLowerCase();
  const byLabel = types.filter(({ label }) => label.toLowerCase().includes(wanted));
  const byKeyword = types.filter(
    (type) => !byLabel.includes(type) && ` ${type.keywords}`.includes(` ${wanted}`),
  );
  return [...byLabel, ...byKeyword];
}
