import { List } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Menu, MenuItem } from '#ui/menu.tsx';
import { scrollToSection } from '../../lib/scroll-to-section.ts';
import type { Heading } from '../markdown/to-html-tree.ts';
import styles from './contents-list.module.css';

export function ContentsList({ headings }: { headings: Heading[] }) {
  const current = useCurrentHeading(headings);
  return (
    <nav aria-label="On this page" className={styles.contents}>
      <h2>On this page</h2>
      <ul>
        {headings.map(({ id, text, level }) => (
          <li key={id} data-level={level}>
            <a
              href={`#${id}`}
              title={text}
              aria-current={id === current ? 'location' : undefined}
              onClick={(event) => {
                event.preventDefault();
                openSection(id);
              }}
            >
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The same list behind a button, for windows too narrow for the column. */
export function ContentsButton({ headings }: { headings: Heading[] }) {
  return (
    <div className={styles.button}>
      <Menu
        label="On this page"
        trigger={(trigger) => (
          <Button look="quiet" {...trigger}>
            <List size={16} aria-hidden />
            On this page
          </Button>
        )}
      >
        {headings.map(({ id, text, level }) => (
          <MenuItem key={id} onSelect={() => openSection(id)}>
            <span className={level === 3 ? styles.nested : undefined}>{text}</span>
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
}

function openSection(id: string): void {
  history.replaceState(history.state, '', `#${id}`);
  scrollToSection(id);
}

function useCurrentHeading(headings: Heading[]): string | undefined {
  const [current, setCurrent] = useState(headings[0]?.id);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const passed = headings.filter(({ id }) => {
          const top = document.getElementById(id)?.getBoundingClientRect().top;
          return top !== undefined && top < 96;
        });
        const end = window.innerHeight + window.scrollY >= document.body.scrollHeight - 2;
        const last = end && window.scrollY > 0 ? headings.at(-1) : passed.at(-1);
        setCurrent((last ?? headings[0])?.id);
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
    };
  }, [headings]);
  return current;
}
