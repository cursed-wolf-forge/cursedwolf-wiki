import { Link } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '#ui/button.tsx';
import { useTree } from '../../lib/queries.ts';
import { useNewPage } from '../editing/use-new-page.ts';
import { loadRecentPages } from '../search/recent-pages.ts';
import { ScreenHeader } from '../shell/screen-header.tsx';
import { useShell } from '../shell/shell-context.ts';
import styles from './not-found.module.css';

export function NotFound({ path }: { path: string }) {
  const pages = useTree().data?.pages ?? [];
  const { openDialog } = useShell();
  const newPage = useNewPage();
  const words = (path.split('/').at(-1) ?? '').replaceAll('-', ' ');
  const recent = loadRecentPages().flatMap(
    (recentPath) => pages.find((page) => page.path === recentPath) ?? [],
  );
  useEffect(() => {
    document.title = 'Page not found · Cursed Wolf Wiki';
  }, []);

  return (
    <>
      <ScreenHeader path="" title="Page not found" search />
      <main id="content" className={styles.screen}>
        <h1 tabIndex={-1}>There is no page here</h1>
        <p>
          Nothing in the wiki has the address <code>/{path}</code>. It may have been moved, renamed
          or deleted.
        </p>
        <div className={styles.actions}>
          <Button look="primary" onClick={() => openDialog({ kind: 'palette', query: words })}>
            <Search size={16} aria-hidden />
            Search for "{words}"
          </Button>
          <Button onClick={() => newPage('', words)}>Create page "{words}"</Button>
        </div>
        {recent.length > 0 && (
          <>
            <h2>Recent pages</h2>
            <ul>
              {recent.map((page) => (
                <li key={page.path}>
                  <Link to="/$" params={{ _splat: page.path }}>
                    {page.title}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
