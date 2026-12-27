import { ORPCError } from '@orpc/client';
import { Button } from '#ui/button.tsx';
import { EmptyState } from '#ui/empty-state.tsx';
import { Skeleton } from '#ui/skeleton.tsx';
import { NotFound } from '../reading/not-found.tsx';
import { ScreenHeader } from '../shell/screen-header.tsx';
import type { EditTarget } from './edit-target.ts';
import styles from './edit-screen.module.css';
import { PageEditor } from './page-editor.tsx';
import { useOpenedSession } from './use-opened-session.ts';

type EditScreenProps = { target: EditTarget; fresh: { title: string } | null };

export function EditScreen({ target, fresh }: EditScreenProps) {
  const opened = useOpenedSession(target, fresh);
  if (opened.kind === 'open') {
    return (
      <PageEditor
        session={opened.session}
        continuedFrom={opened.continuedFrom}
        other={opened.other}
      />
    );
  }
  if (
    opened.kind === 'failed' &&
    target.kind === 'page' &&
    opened.error instanceof ORPCError &&
    opened.error.code === 'NOT_FOUND'
  ) {
    return <NotFound path={target.path} />;
  }
  return (
    <>
      <ScreenHeader path={target.kind === 'page' ? target.path : ''} title="" />
      <main id="content" className={styles.waiting}>
        {opened.kind === 'opening' ? (
          <Skeleton lines={9} />
        ) : (
          <EmptyState
            title="Couldn't open this page for editing."
            actions={
              <Button look="primary" onClick={opened.retry}>
                Retry
              </Button>
            }
          >
            Can't reach the wiki. Check that this device is on the tailnet.
          </EmptyState>
        )}
      </main>
    </>
  );
}
