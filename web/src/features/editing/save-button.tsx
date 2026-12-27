import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Dialog } from '#ui/dialog.tsx';
import { TextField } from '#ui/field.tsx';
import { MOD_LABEL } from '../../lib/use-shortcut.ts';
import styles from './save-button.module.css';

type SaveButtonProps = {
  saving: boolean;
  /** Why the page cannot be saved right now, or null when it can. */
  blocked: string | null;
  placeholder: string;
  onSave: (note?: string) => void;
};

export function SaveButton({ saving, blocked, placeholder, onSave }: SaveButtonProps) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const disabled = saving || blocked !== null;
  const saveWithNote = () => {
    setAsking(false);
    onSave(note.trim() || undefined);
    setNote('');
  };
  return (
    <div className={styles.group}>
      <Button
        look="primary"
        busy={saving}
        disabled={disabled}
        title={blocked ?? `Save and close (${MOD_LABEL}+Enter)`}
        className={styles.save}
        onClick={() => onSave()}
      >
        {saving ? 'Saving…' : 'Save'}
      </Button>
      <Button
        look="primary"
        disabled={disabled}
        aria-label="Save with a note"
        title={blocked ?? 'Save with a note'}
        className={styles.more}
        onClick={() => setAsking(true)}
      >
        <ChevronDown size={16} aria-hidden />
      </Button>
      {asking && (
        <Dialog
          title="Save with a note"
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button onClick={() => setAsking(false)}>Cancel</Button>
              <Button look="primary" onClick={saveWithNote}>
                Save page
              </Button>
            </>
          }
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveWithNote();
            }}
          >
            <TextField
              data-autofocus
              label="What changed? (optional)"
              hint="Shown in the page's history."
              placeholder={placeholder}
              value={note}
              onChange={setNote}
            />
          </form>
        </Dialog>
      )}
    </div>
  );
}
