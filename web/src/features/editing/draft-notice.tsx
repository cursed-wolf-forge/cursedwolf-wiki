import { useMutation } from '@tanstack/react-query';
import { Button } from '#ui/button.tsx';
import { Notice } from '#ui/notice.tsx';
import { toShortTime } from '../../lib/format-time.ts';
import { DiscardDialog } from './discard-dialog.tsx';
import { useState } from 'react';
import { useDiscardDraft } from './use-discard-draft.ts';

type DraftNoticeProps = { path: string; savedAt: string; onContinue: () => void };

export function DraftNotice({ path, savedAt, onContinue }: DraftNoticeProps) {
  const [asking, setAsking] = useState(false);
  const discard = useMutation({
    mutationFn: useDiscardDraft(),
    onSuccess: () => setAsking(false),
  });
  return (
    <>
      <Notice
        tone="warning"
        actions={
          <>
            <Button onClick={onContinue}>Continue editing</Button>
            <Button look="quiet" onClick={() => setAsking(true)}>
              Discard
            </Button>
          </>
        }
      >
        You have unsaved changes from {toShortTime(savedAt)}.
      </Notice>
      {asking && (
        <DiscardDialog
          busy={discard.isPending}
          onDiscard={() => discard.mutate({ kind: 'page', path })}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
