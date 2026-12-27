import { Link2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { copyLink } from '../../lib/copy-link.ts';
import styles from './heading-link.module.css';

type HeadingLinkProps = ComponentProps<'h2'> & { level: 'h2' | 'h3' | 'h4' | 'h5' | 'h6' };

export function HeadingLink({ level: Level, children, id, ...props }: HeadingLinkProps) {
  return (
    <Level {...props} id={id} className={styles.heading} tabIndex={-1}>
      {children}
      {id !== undefined && (
        <a
          href={`#${id}`}
          className={styles.link}
          aria-label="Copy link to this section"
          title="Copy link to this section"
          onClick={() => copyLink(`${window.location.pathname}#${id}`)}
        >
          <Link2 size={16} aria-hidden />
        </a>
      )}
    </Level>
  );
}
