import { lazy, useState } from 'react';
import type { ShellDialog } from './shell-context.ts';

const importPalette = () => import('../search/palette.tsx');
const LazyPalette = lazy(() => importPalette().then((module) => ({ default: module.Palette })));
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

// A lazy component skips its first render even once downloaded, which loses keys typed after Ctrl+K.
let preloadedPalette: typeof LazyPalette | Awaited<ReturnType<typeof importPalette>>['Palette'] =
  LazyPalette;

export async function preloadPalette(): Promise<void> {
  preloadedPalette = (await importPalette()).Palette;
}

type AppDialogProps = { dialog: ShellDialog; onClose: () => void };

export function AppDialog({ dialog, onClose }: AppDialogProps) {
  const [Palette] = useState(() => preloadedPalette);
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
