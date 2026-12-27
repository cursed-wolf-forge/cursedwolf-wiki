import { Link } from '@tanstack/react-router';
import { Menu as MenuIcon, PanelLeftOpen, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from '#ui/button.tsx';
import { usePhone } from '../../lib/use-media.ts';
import { useTree } from '../../lib/queries.ts';
import { listAncestors } from '../page-tree/build-tree.ts';
import styles from './screen-header.module.css';
import { useShell } from './shell-context.ts';

type ScreenHeaderProps = {
  path: string;
  /** Empty where the page shows its title right below. */
  title: string;
  /** The parent to show for a page that does not exist yet. */
  parent?: string;
  search?: boolean;
  children?: ReactNode;
};

export function ScreenHeader({ path, title, parent, search = false, children }: ScreenHeaderProps) {
  const { toggleSidebar, sidebarShown, openDialog } = useShell();
  const phone = usePhone();
  const pages = useTree().data?.pages ?? [];
  const ancestors = parent === undefined ? listAncestors(path) : listPath(parent);
  const crumbs = ancestors.flatMap(
    (ancestor) => pages.find((page) => page.path === ancestor) ?? [],
  );

  return (
    <header className={styles.header}>
      {!sidebarShown && (
        <IconButton label={phone ? 'Open pages' : 'Show sidebar'} onClick={toggleSidebar}>
          {phone ? <MenuIcon size={20} aria-hidden /> : <PanelLeftOpen size={18} aria-hidden />}
        </IconButton>
      )}
      <nav aria-label="Breadcrumb" className={styles.crumbs}>
        <ol>
          {!phone &&
            crumbs.map((page) => (
              <li key={page.path} title={page.title}>
                <Link to="/$" params={{ _splat: page.path }}>
                  {page.title}
                </Link>
              </li>
            ))}
          {title !== '' && (
            <li aria-current="page" title={title}>
              <span>{title}</span>
            </li>
          )}
        </ol>
      </nav>
      <div className={styles.actions}>
        {phone && search && (
          <IconButton label="Search" onClick={() => openDialog({ kind: 'palette', query: '' })}>
            <Search size={20} aria-hidden />
          </IconButton>
        )}
        {children}
      </div>
    </header>
  );
}

function listPath(path: string): string[] {
  return path === '' ? [] : [...listAncestors(path), path];
}
