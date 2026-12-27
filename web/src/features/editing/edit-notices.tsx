import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState, useSyncExternalStore } from 'react';
import { Button } from '#ui/button.tsx';
import { Notice } from '#ui/notice.tsx';
import type { Page } from '../../contract/contract.ts';
import { orpc } from '../../lib/api.ts';
import { toRelativeTime, toShortTime } from '../../lib/format-time.ts';
import styles from './edit-notices.module.css';
import type { EditingSession } from './editing-session.ts';
import { deleteOtherDraft, type OpenedSession, saveOtherDraft } from './open-editing-session.ts';

type EditNoticesProps = Omit<OpenedSession, 'session'> & {
  session: EditingSession;
  online: boolean;
  risks: string[];
  onUseVisual: () => void;
  latest: Page | undefined;
  onRetry: () => void;
};

export function EditNotices(props: EditNoticesProps) {
  const { session, online, risks, onUseVisual, continuedFrom, latest, onRetry } = props;
  const { target, dirty, draft, save, base } = useSyncExternalStore(
    session.subscribe,
    session.getState,
  );
  const [other, setOther] = useState(props.other);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const dismiss = (id: string) => (
    <Button look="quiet" onClick={() => setDismissed([...dismissed, id])}>
      Dismiss
    </Button>
  );
  const notices: ReactNode[] = [];

  if (save.kind === 'failed') {
    notices.push(
      <Notice key="failed" tone="danger" actions={<Button onClick={onRetry}>Retry</Button>}>
        {save.reason === 'unreachable' ? "Can't reach the wiki." : `Couldn't save. ${save.message}`}{' '}
        {draft === 'lost'
          ? 'This device could not keep a draft, so copy your text before you close the page.'
          : 'Your draft is safe on this device.'}
      </Notice>,
    );
  } else if (draft === 'lost') {
    notices.push(
      <Notice key="lost" tone="danger">
        This device can't keep a draft. Save now, or copy your text before you close the page.
      </Notice>,
    );
  }
  if (!online && dirty) {
    notices.push(
      <Notice key="offline" tone="warning">
        Offline. Changes are kept on this device. Press Save when you are connected again.
      </Notice>,
    );
  }
  if (other !== null) {
    notices.push(
      <Notice
        key="other"
        tone="warning"
        actions={
          <>
            <Button
              onClick={() => {
                const { markdown } = session.getState();
                void saveOtherDraft(target, markdown);
                session.replace(other.markdown);
                setOther({ markdown, savedAt: new Date().toISOString() });
              }}
            >
              Switch to it
            </Button>
            <Button
              look="quiet"
              onClick={() => {
                void deleteOtherDraft(target);
                setOther(null);
              }}
            >
              Delete it
            </Button>
          </>
        }
      >
        There is another draft of this page, from {toShortTime(other.savedAt)}.
      </Notice>,
    );
  }
  if (save.kind === 'saved' && save.merged && target.kind === 'page') {
    notices.push(<MergeNotice key="merged" path={target.path} />);
  } else if (
    latest !== undefined &&
    base.blob !== null &&
    latest.blob !== base.blob &&
    save.kind !== 'saving' &&
    !dismissed.includes(latest.blob)
  ) {
    notices.push(
      <Notice key="newer" actions={dismiss(latest.blob)}>
        {latest.updatedBy} changed this page {toRelativeTime(latest.updatedAt)}. Saving merges your
        changes with theirs.
      </Notice>,
    );
  }
  if (risks.length > 0 && !dismissed.includes('risks')) {
    notices.push(
      <Notice
        key="risks"
        actions={
          <>
            <Button onClick={onUseVisual}>Open visual editor anyway</Button>
            {dismiss('risks')}
          </>
        }
      >
        Opened as Markdown, because the visual editor can't safely edit {toList(risks)}.
      </Notice>,
    );
  }
  if (continuedFrom !== null && dirty && !dismissed.includes('continued')) {
    notices.push(
      <Notice key="continued" actions={dismiss('continued')}>
        Continuing your draft from {toShortTime(continuedFrom)}.
      </Notice>,
    );
  }
  return notices.length === 0 ? null : <div className={styles.notices}>{notices}</div>;
}

function MergeNotice({ path }: { path: string }) {
  const theirs = useQuery(
    orpc.history.list.queryOptions({ input: { path }, staleTime: 0 }),
  ).data?.versions.at(1);
  return (
    <Notice
      actions={
        theirs !== undefined && (
          <Link
            to="/$"
            params={{ _splat: path }}
            search={{ history: true, version: theirs.sha }}
            className={styles.view}
          >
            View
          </Link>
        )
      }
    >
      {theirs === undefined
        ? 'Saved, and merged with newer changes to this page.'
        : `Saved, and merged with changes ${theirs.by} made ${toRelativeTime(theirs.at)}.`}
    </Notice>
  );
}

function toList(items: string[]): string {
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(items);
}
