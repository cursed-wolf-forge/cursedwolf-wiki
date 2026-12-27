import { Link } from '@tanstack/react-router';
import { PanelLeftClose, Plus, Search } from 'lucide-react';
import { Button, IconButton } from '#ui/button.tsx';
import { MOD_LABEL } from '../../lib/use-shortcut.ts';
import { UnsavedPages } from '../page-tree/unsaved-pages.tsx';
import { PageTree } from '../page-tree/page-tree.tsx';
import { useNewPage } from '../editing/use-new-page.ts';
import { SettingsMenu } from './settings-menu.tsx';
import { useShell } from './shell-context.ts';
import styles from './sidebar.module.css';

export function Sidebar() {
  const { openDialog, toggleSidebar } = useShell();
  const newPage = useNewPage();
  return (
    <div className={styles.sidebar}>
      <div className={styles.top}>
        <Link to="/" className={styles.name}>
          <img src="/favicon.svg" alt="" width={20} height={20} />
          Cursedwolf Wiki
        </Link>
        <IconButton label={`Hide sidebar (${MOD_LABEL}+\\)`} onClick={toggleSidebar}>
          <PanelLeftClose size={18} aria-hidden />
        </IconButton>
      </div>
      <button
        type="button"
        className={styles.search}
        onClick={() => openDialog({ kind: 'palette', query: '' })}
      >
        <Search size={16} aria-hidden />
        <span>Search</span>
        <kbd>{MOD_LABEL} K</kbd>
      </button>
      <nav aria-label="Pages" className={styles.pages}>
        <UnsavedPages />
        <PageTree />
      </nav>
      <div className={styles.bottom}>
        <Button look="quiet" onClick={() => newPage('')}>
          <Plus size={18} aria-hidden />
          New page
        </Button>
        <SettingsMenu />
      </div>
    </div>
  );
}
