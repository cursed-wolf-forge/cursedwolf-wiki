import { Link, useNavigate } from '@tanstack/react-router';
import { ORPCError } from '@orpc/client';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { Button } from '#ui/button.tsx';
import { EmptyState } from '#ui/empty-state.tsx';
import { Notice } from '#ui/notice.tsx';
import { Skeleton } from '#ui/skeleton.tsx';
import { isUnreachable } from '../../lib/api.ts';
import type { ReadablePage } from '../../lib/queries.ts';
import { useReadablePage, useTree } from '../../lib/queries.ts';
import { scrollToSection } from '../../lib/scroll-to-section.ts';
import { useShortcut } from '../../lib/use-shortcut.ts';
import { DraftNotice } from '../editing/draft-notice.tsx';
import { usePageDraft } from '../editing/use-drafts.ts';
import { useNewPage } from '../editing/use-new-page.ts';
import { rememberPlace, restorePlace } from '../editing/reading-place.ts';
import { MarkdownView } from '../markdown/markdown-view.tsx';
import { readHeadings } from '../markdown/to-html-tree.ts';
import { useHtmlTree } from '../markdown/use-html-tree.ts';
import { buildTree, listChildren } from '../page-tree/build-tree.ts';
import { saveRecentPage } from '../search/recent-pages.ts';
import { ScreenHeader } from '../shell/screen-header.tsx';
import { useSingleKeys } from '../shell/use-single-keys.ts';
import { ContentsButton, ContentsList } from './contents-list.tsx';
import { EditButton } from './edit-button.tsx';
import { LoadFailure } from './load-failure.tsx';
import { NotFound } from './not-found.tsx';
import { PageMenu } from './page-menu.tsx';
import styles from './read-screen.module.css';
import { UpdatedLine } from './updated-line.tsx';
import { useTasks } from './use-tasks.ts';

const VersionView = lazy(() =>
  import('../history/version-view.tsx').then((module) => ({ default: module.VersionView })),
);
const HistoryPanel = lazy(() =>
  import('../history/history-panel.tsx').then((module) => ({ default: module.HistoryPanel })),
);

type ReadScreenProps = {
  path: string;
  hash: string;
  history: boolean;
  version: string | undefined;
};

export function ReadScreen({ path, hash, history, version }: ReadScreenProps) {
  const { page, draft, error, refetch } = useReadablePage(path);
  const pageDraft = usePageDraft(path, draft);
  const navigate = useNavigate();
  const [singleKeys] = useSingleKeys();
  const edit = () => {
    rememberPlace(path);
    void navigate({ to: '/$', params: { _splat: path }, search: { edit: true } });
  };
  useShortcut({ key: 'e' }, edit, singleKeys && page !== undefined);

  if (page === undefined && error instanceof ORPCError && error.code === 'NOT_FOUND') {
    return <NotFound path={path} />;
  }
  return (
    <div className={styles.layout}>
      <div className={styles.page}>
        <ScreenHeader path={path} title={page?.title ?? ''} search>
          {page !== undefined && (
            <>
              <EditButton onEdit={edit} />
              <PageMenu page={page} />
            </>
          )}
        </ScreenHeader>
        <main id="content" className={styles.screen}>
          {page !== undefined && error !== null && (
            <div className={styles.notice}>
              <Notice
                tone="warning"
                actions={<Button onClick={() => void refetch()}>Retry</Button>}
              >
                {isUnreachable(error) ? "Can't reach the wiki." : error.message} This is the copy
                from your last visit.
              </Notice>
            </div>
          )}
          {page !== undefined && (
            <Suspense fallback={<PageSkeleton />}>
              {version === undefined ? (
                <Article
                  page={page}
                  draft={pageDraft}
                  hash={hash}
                  historyShown={history}
                  onEdit={edit}
                />
              ) : (
                <VersionView
                  path={path}
                  title={page.title}
                  version={version}
                  hasDraft={pageDraft !== null}
                />
              )}
            </Suspense>
          )}
          {page === undefined && error === null && <PageSkeleton />}
          {page === undefined && error !== null && (
            <div className={styles.article}>
              <LoadFailure
                title="Couldn't load this page."
                error={error}
                onRetry={() => void refetch()}
              />
            </div>
          )}
        </main>
      </div>
      {history && (
        <Suspense>
          <HistoryPanel path={path} version={version} />
        </Suspense>
      )}
    </div>
  );
}

type ArticleProps = {
  page: ReadablePage;
  draft: { savedAt: string } | null;
  hash: string;
  historyShown: boolean;
  onEdit: () => void;
};

function Article({ page, draft, hash, historyShown, onEdit }: ArticleProps) {
  const { path } = page;
  const tasks = useTasks(page, draft !== null);
  const tree = useHtmlTree(tasks.markdown);
  const headings = readHeadings(tree);
  const title = useRef<HTMLHeadingElement>(null);
  const showContents = headings.length >= 3;
  const isEmpty = tree.children.every((node) => node.type === 'text' && node.value.trim() === '');

  useEffect(() => {
    saveRecentPage(path);
    if (hash !== '' && scrollToSection(hash)) return;
    title.current?.focus({ preventScroll: true });
    restorePlace(path);
  }, [path, hash]);
  useEffect(() => {
    document.title = `${page.title} · Cursed Wolf Wiki`;
  }, [page.title]);

  return (
    <>
      {draft !== null && tasks.status === null && (
        <div className={styles.notice}>
          <DraftNotice path={path} savedAt={draft.savedAt} onContinue={onEdit} />
        </div>
      )}
      <div className={styles.columns}>
        <article
          className={styles.article}
          data-contents={(showContents && !historyShown) || undefined}
        >
          <h1 ref={title} tabIndex={-1} className={styles.title}>
            {page.title}
          </h1>
          <div className={styles.meta}>
            <UpdatedLine path={path} at={page.updatedAt} by={page.updatedBy} />
            <span role="status">{tasks.status}</span>
            {showContents && <ContentsButton headings={headings} />}
          </div>
          {isEmpty ? (
            <EmptyPage path={path} onEdit={onEdit} />
          ) : (
            <MarkdownView tree={tree} location={page} onToggleTask={tasks.toggle} />
          )}
        </article>
        {showContents && !historyShown && <ContentsList headings={headings} />}
      </div>
    </>
  );
}

function EmptyPage({ path, onEdit }: { path: string; onEdit: () => void }) {
  const pages = useTree().data?.pages ?? [];
  const newPage = useNewPage();
  if (path === '' && pages.length <= 1) {
    return (
      <EmptyState
        title="No pages yet"
        actions={<Button onClick={() => newPage('')}>New page</Button>}
      >
        Pages you write appear in the sidebar.
      </EmptyState>
    );
  }
  const children = listChildren(buildTree(pages), path);
  if (children.length > 0) {
    return (
      <>
        <h2 className={styles.childrenTitle}>Pages in this section</h2>
        <ul className={styles.children}>
          {children.map((child) => (
            <li key={child.path}>
              <Link to="/$" params={{ _splat: child.path }}>
                {child.title}
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <EmptyState
      title="This page is empty"
      actions={<Button onClick={onEdit}>Start writing</Button>}
    >
      It has a title and nothing else so far.
    </EmptyState>
  );
}

function PageSkeleton() {
  return (
    <div className={styles.article}>
      <div className={styles.skeletonTitle}>
        <Skeleton lines={1} />
      </div>
      <Skeleton lines={9} />
    </div>
  );
}
