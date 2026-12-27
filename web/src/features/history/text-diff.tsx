import { diffLines } from 'diff';
import { VisuallyHidden } from '#ui/visually-hidden.tsx';
import styles from './text-diff.module.css';

const CONTEXT = 3;
const SHORTEST_FOLD = 4;

type Line = { kind: 'same' | 'added' | 'removed'; text: string };

/** Two texts as one list of lines. Long runs that did not change are folded away. */
export function TextDiff({ before, after }: { before: string; after: string }) {
  const lines = toLines(before, after);
  if (lines.every((line) => line.kind === 'same')) return <p>There is no difference.</p>;
  return (
    <div className={styles.diff}>
      {toRuns(lines).map((run, index) =>
        run.folded ? (
          <details key={index}>
            <summary>{run.lines.length} unchanged lines</summary>
            <Lines lines={run.lines} />
          </details>
        ) : (
          <Lines key={index} lines={run.lines} />
        ),
      )}
    </div>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  return lines.map((line, index) => (
    <div key={index} className={styles[line.kind]}>
      <span aria-hidden className={styles.sign}>
        {{ same: '', added: '+', removed: '−' }[line.kind]}
      </span>
      {line.kind !== 'same' && (
        <VisuallyHidden>{line.kind === 'added' ? 'Added:' : 'Removed:'}</VisuallyHidden>
      )}
      <span className={styles.text}>{line.text || ' '}</span>
    </div>
  ));
}

function toLines(before: string, after: string): Line[] {
  return diffLines(before, after).flatMap(({ value, added, removed }) => {
    const kind = added ? 'added' : removed ? 'removed' : 'same';
    return value
      .replace(/\n$/, '')
      .split('\n')
      .map((text) => ({ kind, text }) as const);
  });
}

function toRuns(lines: Line[]): { folded: boolean; lines: Line[] }[] {
  const near = lines.map((_, index) =>
    lines
      .slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1)
      .some((line) => line.kind !== 'same'),
  );
  const runs: { folded: boolean; lines: Line[] }[] = [];
  lines.forEach((line, index) => {
    const folded = near[index] === false;
    const last = runs.at(-1);
    if (last?.folded === folded) last.lines.push(line);
    else runs.push({ folded, lines: [line] });
  });
  return runs.map((run) => ({ ...run, folded: run.folded && run.lines.length >= SHORTEST_FOLD }));
}
