import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { Suspense, useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Notice } from '#ui/notice.tsx';
import { SegmentedControl } from '#ui/segmented-control.tsx';
import { Skeleton } from '#ui/skeleton.tsx';
import { showToast } from '#ui/toast.tsx';
import { VisuallyHidden } from '#ui/visually-hidden.tsx';
import { api, orpc } from '../../lib/api.ts';
import { toFullTime } from '../../lib/format-time.ts';
import { pageOptions } from '../../lib/queries.ts';
import { setText } from '../editing/front-matter.ts';
import { MarkdownView } from '../markdown/markdown-view.tsx';
import { useHtmlTree } from '../markdown/use-html-tree.ts';
import { LoadFailure } from '../reading/load-failure.tsx';
import { type DiffBlock, diffBlocks } from './diff-blocks.ts';
import { TextDiff } from './text-diff.tsx';
import styles from './version-view.module.css';

type VersionViewProps = { path: string; title: string; version: string; hasDraft: boolean };

export function VersionView({ path, title, version, hasDraft }: VersionViewProps) {
  const [view, setView] = useState<'page' | 'markdown'>('page');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const versions = useQuery(orpc.history.list.queryOptions({ input: { path } })).data?.versions;
  const position = versions?.findIndex(({ sha }) => sha === version) ?? -1;
  const entry = versions?.[position];
  const previous = versions?.[position + 1];
  const chosen = useQuery(toVersionOptions(path, version));
  const before = useQuery({
    ...toVersionOptions(path, previous?.sha ?? ''),
    enabled: previous !== undefined,
  });

  const restore = useMutation({
    mutationFn: async (markdown: string) => {
      const { blob, markdown: current } = await queryClient.fetchQuery({
        ...pageOptions(path),
        staleTime: 0,
      });
      const when = entry === undefined ? '' : ` from ${toFullTime(entry.at)}`;
      return api.page.save({
        query: { path },
        body: {
          markdown: setText(current, markdown),
          baseBlob: blob,
          message: `Restore ${title}${when}`,
        },
      });
    },
    onSuccess: async ({ page }) => {
      queryClient.setQueryData(pageOptions(path).queryKey, page);
      void queryClient.invalidateQueries({ queryKey: orpc.tree.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.history.key() });
      await navigate({ to: '/$', params: { _splat: path }, search: {} });
      showToast({ text: 'Version restored. The one it replaced is still in the history.' });
    },
  });

  const failure = chosen.error ?? before.error;
  if (failure !== null) {
    return (
      <div className={styles.view}>
        <LoadFailure
          title="Couldn't load this version."
          error={failure}
          onRetry={() => {
            void chosen.refetch();
            if (previous !== undefined) void before.refetch();
          }}
        />
      </div>
    );
  }
  if (chosen.data === undefined || versions === undefined || (previous && !before.data)) {
    return (
      <div className={styles.view}>
        <Skeleton lines={9} />
      </div>
    );
  }

  const { markdown } = chosen.data;
  const old = before.data?.markdown ?? '';
  return (
    <div className={styles.view}>
      <Link to="/$" params={{ _splat: path }} search={{ history: true }} className={styles.back}>
        <ArrowLeft size={16} aria-hidden />
        All versions
      </Link>
      <h1>{title}</h1>
      <p className={styles.about}>
        {entry === undefined
          ? 'An earlier version of this page.'
          : `${entry.message}, by ${entry.by} on ${toFullTime(entry.at)}.`}{' '}
        {previous === undefined ? 'This is the first version.' : 'Changes are marked − and +.'}
      </p>
      <div className={styles.bar}>
        <SegmentedControl
          label="Show changes as"
          value={view}
          options={[
            { value: 'page', label: 'Page' },
            { value: 'markdown', label: 'Markdown' },
          ]}
          onChange={setView}
        />
        {position > 0 && (
          <Button
            busy={restore.isPending}
            disabled={restore.isPending || hasDraft}
            onClick={() => restore.mutate(markdown)}
          >
            {restore.isPending ? 'Restoring…' : 'Restore this version'}
          </Button>
        )}
      </div>
      {position > 0 && hasDraft && (
        <p className={styles.reason}>
          You have unsaved changes on this page. Save or discard them to restore a version.
        </p>
      )}
      {restore.error !== null && (
        <Notice tone="danger">Couldn't restore this version. {restore.error.message}</Notice>
      )}
      {view === 'markdown' ? (
        <TextDiff before={old} after={markdown} />
      ) : (
        <Suspense fallback={<Skeleton lines={9} />}>
          {(previous === undefined
            ? [{ kind: 'same', markdown } as const]
            : diffBlocks(old, markdown)
          ).map((block, index) => (
            <Block key={index} block={block} path={path} />
          ))}
        </Suspense>
      )}
    </div>
  );
}

function Block({ block, path }: { block: DiffBlock; path: string }) {
  const tree = useHtmlTree(block.markdown);
  return (
    <div className={styles[block.kind]}>
      {block.kind !== 'same' && (
        <span className={styles.sign}>
          <span aria-hidden>{block.kind === 'added' ? '+' : '−'}</span>
          <VisuallyHidden>{block.kind === 'added' ? 'Added' : 'Removed'}</VisuallyHidden>
        </span>
      )}
      <MarkdownView tree={tree} location={{ path }} />
    </div>
  );
}

function toVersionOptions(path: string, sha: string) {
  return orpc.history.version.queryOptions({
    input: { path, sha },
    staleTime: Number.POSITIVE_INFINITY,
  });
}
