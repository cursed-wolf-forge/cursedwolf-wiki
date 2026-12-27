import { Link } from '@tanstack/react-router';
import { toFullTime, toRelativeTime } from '../../lib/format-time.ts';
import styles from './updated-line.module.css';

type UpdatedLineProps = { path: string; at: string; by: string };

export function UpdatedLine({ path, at, by }: UpdatedLineProps) {
  return (
    <Link
      to="/$"
      params={{ _splat: path }}
      search={{ history: true }}
      resetScroll={false}
      className={styles.line}
      title={`${toFullTime(at)}. Show history`}
    >
      Updated <time dateTime={at}>{toRelativeTime(at)}</time> by {by}
    </Link>
  );
}
