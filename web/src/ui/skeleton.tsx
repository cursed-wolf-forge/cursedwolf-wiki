import styles from './skeleton.module.css';

/** Placeholder lines that stay invisible for the first 200ms, so quick loads never flicker. */
export function Skeleton({ lines }: { lines: number }) {
  return (
    <div className={styles.skeleton} role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, line) => (
        <div key={line} style={{ width: `${[92, 100, 84, 96, 60][line % 5]}%` }} />
      ))}
    </div>
  );
}
