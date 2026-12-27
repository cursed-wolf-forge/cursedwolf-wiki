import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './sidebar-resizer.module.css';

const MIN = 220;
const MAX = 400;

type SidebarResizerProps = { width: number; onResize: (width: number) => void };

export function SidebarResizer({ width, onResize }: SidebarResizerProps) {
  const resize = (next: number) => onResize(Math.round(Math.min(MAX, Math.max(MIN, next))));
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="Sidebar width"
      aria-orientation="vertical"
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={width}
      className={styles.resizer}
      onDoubleClick={() => resize(272)}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event: PointerEvent<HTMLDivElement>) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX);
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'ArrowLeft') resize(width - 16);
        if (event.key === 'ArrowRight') resize(width + 16);
      }}
    />
  );
}
