import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { type EditTarget, toTargetKey } from './edit-target.ts';
import {
  closeEditingSession,
  openEditingSession,
  type OpenedSession,
} from './open-editing-session.ts';

type Opened =
  | { kind: 'opening' }
  | { kind: 'failed'; error: unknown; retry: () => void }
  | ({ kind: 'open' } & OpenedSession);

/** Holds one session per page. A new page keeps its session when its first save gives it a path. */
export function useOpenedSession(target: EditTarget, fresh: { title: string } | null): Opened {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<Opened>({ kind: 'opening' });
  const [attempt, setAttempt] = useState(0);
  const held = useRef<OpenedSession | null>(null);
  const key = toTargetKey(target);

  useEffect(() => {
    if (held.current !== null) {
      if (toTargetKey(held.current.session.getState().target) === key) return;
      void closeEditingSession(queryClient, held.current.session);
      held.current = null;
      setOpened({ kind: 'opening' });
    }
    let wanted = true;
    openEditingSession(queryClient, target, fresh).then(
      (session) => {
        if (!wanted) return;
        held.current = session;
        void session.session.sendDeviceDraft();
        setOpened({ kind: 'open', ...session });
      },
      (error: unknown) => {
        if (!wanted) return;
        setOpened({ kind: 'failed', error, retry: () => setAttempt((count) => count + 1) });
      },
    );
    return () => {
      wanted = false;
    };
    // oxlint-disable-next-line react/exhaustive-deps -- the key stands for the whole target
  }, [key, attempt, queryClient]);

  useEffect(
    () => () => {
      if (held.current !== null) void closeEditingSession(queryClient, held.current.session);
      held.current = null;
    },
    [queryClient],
  );
  return opened;
}
