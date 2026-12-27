import { createContext, use } from 'react';

export type ShellDialog =
  | { kind: 'palette'; query: string }
  | { kind: 'shortcuts' }
  | { kind: 'move' | 'rename' | 'delete'; path: string };

type Shell = {
  openDialog: (dialog: ShellDialog) => void;
  toggleSidebar: () => void;
  sidebarShown: boolean;
};

export const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const shell = use(ShellContext);
  if (shell === null) throw new Error('useShell needs an AppShell above it');
  return shell;
}
