import { useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Dialog } from '#ui/dialog.tsx';
import { TextField } from '#ui/field.tsx';
import { toParentPath } from '../../lib/page-links.ts';
import { useTree } from '../../lib/queries.ts';
import { useMovePage } from './use-move-page.ts';

type RenameDialogProps = { path: string; onClose: () => void };

export function RenameDialog({ path, onClose }: RenameDialogProps) {
  const current = useTree().data?.pages.find((page) => page.path === path)?.title ?? '';
  const [title, setTitle] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const movePage = useMovePage();

  const rename = () => {
    const next = title.trim();
    if (next === '') return setError('Enter a title for the page.');
    if (next === current) return onClose();
    movePage.mutate({ path, parent: toParentPath(path), title: next }, { onSuccess: onClose });
  };
  return (
    <Dialog
      title="Rename page"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            look="primary"
            busy={movePage.isPending}
            disabled={movePage.isPending}
            onClick={rename}
          >
            {movePage.isPending ? 'Renaming…' : 'Rename page'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!movePage.isPending) rename();
        }}
      >
        <TextField
          data-autofocus
          label="Title"
          hint="The page's address changes too. Links from other pages are updated."
          value={title}
          error={error ?? movePage.error?.message ?? null}
          onChange={(value) => {
            setTitle(value);
            setError(null);
          }}
        />
      </form>
    </Dialog>
  );
}
