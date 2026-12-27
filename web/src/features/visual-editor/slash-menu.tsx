import type { EditorView } from '@milkdown/kit/prose/view';
import type { BlockType } from './block-types.ts';
import { OptionList } from './option-list.tsx';
import { setActiveItem, SLASH_MENU_ID, type SlashMenuState } from './slash-menu-plugin.ts';
import { usePopoverPosition } from './use-popover-position.ts';
import styles from './visual-editor.module.css';

type SlashMenuProps = {
  view: EditorView;
  menu: SlashMenuState;
  onChoose: (type: BlockType) => void;
};

export function SlashMenu({ view, menu, onChoose }: SlashMenuProps) {
  const { from, matches, active, query } = menu;
  const ref = usePopoverPosition(() => view.coordsAtPos(from));
  return (
    <div ref={ref} popover="manual" className={styles.popover}>
      <OptionList
        id={SLASH_MENU_ID}
        label="Insert"
        options={matches}
        active={active}
        toKey={(type) => type.id}
        onActivate={(index) => setActiveItem(view, index)}
        onChoose={onChoose}
      >
        {({ Icon, label }) => (
          <>
            <Icon size={18} aria-hidden />
            {label}
          </>
        )}
      </OptionList>
      {matches.length === 0 && (
        <output className={styles.empty}>
          Nothing to insert matches "{query}". Try "table" or "list".
        </output>
      )}
    </div>
  );
}
