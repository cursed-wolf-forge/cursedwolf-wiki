import type { PointerEvent } from 'react';
import styles from './split-handle.module.css';

const MIN = 30;
const MAX = 70;

type SplitHandleProps = { split: number; onChange: (split: number) => void };

export function SplitHandle({ split, onChange }: SplitHandleProps) {
  const change = (next: number) => onChange(Math.round(Math.min(MAX, Math.max(MIN, next))));
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="Width of the Markdown side"
      aria-orientation="vertical"
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={split}
      className={styles.handle}
      onDoubleClick={() => change(50)}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event: PointerEvent<HTMLDivElement>) => {
        const box = event.currentTarget.parentElement?.getBoundingClientRect();
        if (box === undefined || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        change(((event.clientX - box.left) / box.width) * 100);
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') change(split - 5);
        if (event.key === 'ArrowRight') change(split + 5);
      }}
    />
  );
}
