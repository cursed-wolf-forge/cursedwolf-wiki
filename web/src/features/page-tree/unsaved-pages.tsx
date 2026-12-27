import { Link } from '@tanstack/react-router';
import { FilePen } from 'lucide-react';
import { useDrafts } from '../editing/use-drafts.ts';
import styles from './unsaved-pages.module.css';

/** New pages that have a draft but were never saved, so they are not in the tree yet. */
export function UnsavedPages() {
  const { newPages } = useDrafts();
  if (newPages.length === 0) return null;
  return (
    <section className={styles.section}>
      <h2>Not saved yet</h2>
      <ul>
        {newPages.map(({ draftId, title }) => (
          <li key={draftId}>
            <Link
              to="/$"
              params={{ _splat: '_new' }}
              search={{ draft: draftId }}
              className={styles.link}
              activeProps={{ 'aria-current': 'page' }}
            >
              <FilePen size={16} aria-hidden />
              <span>{title === '' ? 'Untitled page' : title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
