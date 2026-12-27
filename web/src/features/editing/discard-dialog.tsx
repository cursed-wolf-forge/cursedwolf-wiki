import { Button } from '#ui/button.tsx';
import { Dialog } from '#ui/dialog.tsx';

type DiscardDialogProps = { busy: boolean; onDiscard: () => void; onClose: () => void };

export function DiscardDialog({ busy, onDiscard, onClose }: DiscardDialogProps) {
  return (
    <Dialog
      title="Discard your unsaved changes?"
      onClose={onClose}
      footer={
        <>
          <Button data-autofocus onClick={onClose}>
            Keep changes
          </Button>
          <Button look="danger" busy={busy} disabled={busy} onClick={onDiscard}>
            {busy ? 'Discarding…' : 'Discard changes'}
          </Button>
        </>
      }
    >
      <p>Everything you changed since the last save is deleted. This can't be undone.</p>
    </Dialog>
  );
}
