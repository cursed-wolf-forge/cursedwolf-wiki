import { useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Dialog } from '#ui/dialog.tsx';
import { TextDiff } from '../history/text-diff.tsx';
import styles from './reformat-dialog.module.css';

type ReformatDialogProps = {
  changes: { before: string; after: string }[];
  onSave: () => void;
  onEditMarkdown: () => void;
  onClose: () => void;
};

export function ReformatDialog(props: ReformatDialogProps) {
  const { changes, onSave, onEditMarkdown, onClose } = props;
  const [shown, setShown] = useState(false);
  return (
    <Dialog
      wide={shown}
      title="Saving will also reformat other parts of this page"
      onClose={onClose}
      footer={
        <>
          <Button look="quiet" onClick={() => setShown(!shown)}>
            {shown ? 'Hide changes' : 'View changes'}
          </Button>
          <Button onClick={onEditMarkdown}>Edit in Markdown</Button>
          <Button look="primary" onClick={onSave}>
            Save anyway
          </Button>
        </>
      }
    >
      <p>
        The visual editor rewrote {changes.length === 1 ? 'one block' : `${changes.length} blocks`}{' '}
        you may not have touched. The page should look the same, but check before you save.
      </p>
      {shown && (
        <ol className={styles.changes}>
          {changes.map((change, index) => (
            <li key={index}>
              <TextDiff before={change.before} after={change.after} />
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}
