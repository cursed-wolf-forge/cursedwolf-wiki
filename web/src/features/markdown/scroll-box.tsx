import { type ReactNode, useEffect, useRef, useState } from 'react';
import styles from './scroll-box.module.css';

/** Holds content that may be wider than the page. Keyboard users can scroll it when it is. */
export function ScrollBox({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    const observer = new ResizeObserver(() =>
      setOverflows(element.scrollWidth > element.clientWidth + 1),
    );
    observer.observe(element);
    if (element.firstElementChild !== null) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={box}
      data-wide
      className={styles.box}
      {...(overflows && {
        tabIndex: 0,
        role: 'region',
        'aria-label': `${label}, scrolls sideways`,
      })}
    >
      {children}
    </div>
  );
}
