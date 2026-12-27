import { Check, Code, Ellipsis, Eye, Trash2 } from 'lucide-react';
import { IconButton } from '#ui/button.tsx';
import { Menu, MenuItem, MenuSeparator } from '#ui/menu.tsx';
import type { EditMode } from './page-editor.tsx';

type EditMenuProps = {
  /** Set on phones, where the header has no room for the switch. */
  mode: { value: EditMode; onChange: (mode: EditMode) => void } | null;
  keepOriginals: boolean;
  onKeepOriginalsChange: (keep: boolean) => void;
  canDiscard: boolean;
  onDiscard: () => void;
};

export function EditMenu(props: EditMenuProps) {
  const { mode, keepOriginals, onKeepOriginalsChange, canDiscard, onDiscard } = props;
  return (
    <Menu
      label="Editing options"
      trigger={(trigger) => (
        <IconButton {...trigger} label="Editing options">
          <Ellipsis size={18} aria-hidden />
        </IconButton>
      )}
    >
      {mode !== null && (
        <>
          <MenuItem
            icon={mode.value === 'visual' ? <Code size={16} /> : <Eye size={16} />}
            onSelect={() => mode.onChange(mode.value === 'visual' ? 'markdown' : 'visual')}
          >
            {mode.value === 'visual' ? 'Edit as Markdown' : 'Use the visual editor'}
          </MenuItem>
          <MenuSeparator />
        </>
      )}
      <MenuItem
        checked={!keepOriginals}
        icon={!keepOriginals && <Check size={16} />}
        onSelect={() => onKeepOriginalsChange(false)}
      >
        Shrink large photos
      </MenuItem>
      <MenuItem
        checked={keepOriginals}
        icon={keepOriginals && <Check size={16} />}
        onSelect={() => onKeepOriginalsChange(true)}
      >
        Keep original photos
      </MenuItem>
      {canDiscard && (
        <>
          <MenuSeparator />
          <MenuItem danger icon={<Trash2 size={16} />} onSelect={onDiscard}>
            Discard draft…
          </MenuItem>
        </>
      )}
    </Menu>
  );
}
