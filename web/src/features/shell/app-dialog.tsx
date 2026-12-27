import { lazy } from 'react';
import type { ShellDialog } from './shell-context.ts';

const Palette = lazy(() =>
  import('../search/palette.tsx').then((module) => ({ default: module.Palette })),
);
const ShortcutsDialog = lazy(() =>
  import('./shortcuts-dialog.tsx').then((module) => ({ default: module.ShortcutsDialog })),
);
const MoveDialog = lazy(() =>
  import('../organising/move-dialog.tsx').then((module) => ({ default: module.MoveDialog })),
);
const RenameDialog = lazy(() =>
  import('../organising/rename-dialog.tsx').then((module) => ({ default: module.RenameDialog })),
);
const DeleteDialog = lazy(() =>
  import('../organising/delete-dialog.tsx').then((module) => ({ default: module.DeleteDialog })),
);

type AppDialogProps = { dialog: ShellDialog; onClose: () => void };

export function AppDialog({ dialog, onClose }: AppDialogProps) {
  switch (dialog.kind) {
    case 'palette':
      return <Palette initialQuery={dialog.query} onClose={onClose} />;
    case 'shortcuts':
      return <ShortcutsDialog onClose={onClose} />;
    case 'move':
      return <MoveDialog path={dialog.path} onClose={onClose} />;
    case 'rename':
      return <RenameDialog path={dialog.path} onClose={onClose} />;
    case 'delete':
      return <DeleteDialog path={dialog.path} onClose={onClose} />;
    default:
      return dialog satisfies never;
  }
}
