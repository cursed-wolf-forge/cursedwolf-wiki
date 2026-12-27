import { Outlet, useLocation } from '@tanstack/react-router';
import { type CSSProperties, Suspense, useMemo, useState } from 'react';
import * as z from 'zod/mini';
import { Toaster } from '#ui/toast.tsx';
import { usePhone } from '../../lib/use-media.ts';
import { useShortcut } from '../../lib/use-shortcut.ts';
import { useStored } from '../../lib/use-stored.ts';
import { AppDialog } from './app-dialog.tsx';
import styles from './app-shell.module.css';
import { ShellContext, type ShellDialog } from './shell-context.ts';
import { Sidebar } from './sidebar.tsx';
import { SidebarDrawer } from './sidebar-drawer.tsx';
import { SidebarResizer } from './sidebar-resizer.tsx';
import { useSingleKeys } from './use-single-keys.ts';

export function AppShell() {
  const phone = usePhone();
  const [open, setOpen] = useStored('sidebar-open', z.boolean(), true);
  const [width, setWidth] = useStored('sidebar-width', z.number(), 272);
  // The drawer belongs to the page it was opened on, so following a link closes it.
  const [drawerPage, setDrawerPage] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ShellDialog | null>(null);
  const [singleKeys] = useSingleKeys();
  const { pathname } = useLocation();
  const drawer = phone && drawerPage === pathname;

  const toggleSidebar = () => (phone ? setDrawerPage(drawer ? null : pathname) : setOpen(!open));
  useShortcut({ key: 'k', mod: true }, () => setDialog({ kind: 'palette', query: '' }));
  useShortcut({ key: '\\', mod: true }, toggleSidebar);
  useShortcut({ key: '?' }, () => setDialog({ kind: 'shortcuts' }), singleKeys);

  const sidebarShown = !phone && open;
  const shell = useMemo(
    () => ({ openDialog: setDialog, toggleSidebar, sidebarShown }),
    // oxlint-disable-next-line react/exhaustive-deps -- toggleSidebar depends only on these
    [phone, drawer, open, pathname],
  );

  return (
    <ShellContext value={shell}>
      <a href="#content" className={styles.skip}>
        Skip to content
      </a>
      <div className={styles.shell} style={{ '--sidebar': `${width}px` } as CSSProperties}>
        {sidebarShown && (
          <div className={styles.sidebar}>
            <Sidebar />
            <SidebarResizer width={width} onResize={setWidth} />
          </div>
        )}
        <div className={styles.main}>
          <Outlet />
        </div>
      </div>
      {drawer && <SidebarDrawer onClose={() => setDrawerPage(null)} />}
      {dialog !== null && (
        <Suspense>
          <AppDialog dialog={dialog} onClose={() => setDialog(null)} />
        </Suspense>
      )}
      <Toaster />
    </ShellContext>
  );
}
