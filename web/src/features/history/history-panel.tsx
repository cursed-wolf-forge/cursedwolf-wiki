import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button, IconButton } from '#ui/button.tsx';
import { Skeleton } from '#ui/skeleton.tsx';
import type { Version } from '../../contract/contract.ts';
import { orpc } from '../../lib/api.ts';
import { toFullTime } from '../../lib/format-time.ts';
import styles from './history-panel.module.css';

type HistoryPanelProps = { path: string; version: string | undefined };

export function HistoryPanel({ path, version }: HistoryPanelProps) {
  const navigate = useNavigate();
  const { data, error, refetch } = useQuery(
    orpc.history.list.queryOptions({ input: { path }, staleTime: 0 }),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const close = () =>
    void navigate({ to: '/$', params: { _splat: path }, search: {}, resetScroll: false });

  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <aside
      aria-label="Page history"
      className={styles.panel}
      data-chosen={version !== undefined || undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <header className={styles.header}>
        <h2 ref={heading} tabIndex={-1}>
          History
        </h2>
        <IconButton label="Close history" onClick={close}>
          <X size={18} aria-hidden />
        </IconButton>
      </header>
      <div className={styles.versions}>
        {data === undefined && error === null && <Skeleton lines={6} />}
        {data === undefined && error !== null && (
          <div className={styles.failed}>
            <p>Couldn't load the history.</p>
            <Button onClick={() => void refetch()}>Retry</Button>
          </div>
        )}
        {groupByDay(data?.versions ?? []).map(({ day, versions }) => (
          <section key={day}>
            <h3>{day}</h3>
            <ul>
              {versions.map(({ sha, at, by, message }) => (
                <li key={sha}>
                  <Link
                    to="/$"
                    params={{ _splat: path }}
                    search={{ history: true, version: sha }}
                    title={toFullTime(at)}
                    aria-current={sha === version ? 'true' : undefined}
                    className={styles.version}
                  >
                    <span className={styles.message}>{message}</span>
                    <span className={styles.by}>
                      {new Date(at).toLocaleTimeString(undefined, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      by {by}
                      {sha === data?.versions[0]?.sha && ' (current)'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

function groupByDay(versions: Version[]): { day: string; versions: Version[] }[] {
  const days = Map.groupBy(versions, (version) =>
    new Date(version.at).toLocaleDateString(undefined, { dateStyle: 'long' }),
  );
  return [...days].map(([day, group]) => ({ day, versions: group }));
}
