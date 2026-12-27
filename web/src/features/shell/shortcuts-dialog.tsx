import { Dialog } from '#ui/dialog.tsx';
import { Checkbox } from '#ui/field.tsx';
import { MOD_LABEL } from '../../lib/use-shortcut.ts';
import styles from './shortcuts-dialog.module.css';
import { useSingleKeys } from './use-single-keys.ts';

const SHORTCUTS = [
  { keys: [MOD_LABEL, 'K'], action: 'Search, or link the selected text while editing' },
  { keys: ['E'], action: 'Edit the page' },
  { keys: [MOD_LABEL, 'S'], action: 'Save and keep editing' },
  { keys: [MOD_LABEL, 'Enter'], action: 'Save and close' },
  { keys: [MOD_LABEL, 'Shift', 'M'], action: 'Switch between Visual and Markdown' },
  { keys: [MOD_LABEL, '\\'], action: 'Show or hide the sidebar' },
  { keys: ['Alt', 'F10'], action: 'Go to the formatting buttons' },
  { keys: ['Esc'], action: 'Close a menu or dialog' },
  { keys: ['Esc', 'then Tab'], action: 'Leave the editor with the keyboard' },
  { keys: ['?'], action: 'Show this list' },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const [singleKeys, setSingleKeys] = useSingleKeys();
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      <dl className={styles.list}>
        {SHORTCUTS.map(({ keys, action }) => (
          <div key={action}>
            <dt>{action}</dt>
            <dd>
              {keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <Checkbox
        label="Use the single-key shortcuts E and ?"
        checked={singleKeys}
        onChange={setSingleKeys}
      />
    </Dialog>
  );
}
