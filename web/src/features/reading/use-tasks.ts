import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { showToast } from '#ui/toast.tsx';
import { orpc } from '../../lib/api.ts';
import type { ReadablePage } from '../../lib/queries.ts';
import type { EditingSession } from '../editing/editing-session.ts';
import { toggleTask } from '../markdown/sources.ts';

const SAVE_DELAY = 3000;

type Tasks = { markdown: string; status: string | null; toggle: (offset: number) => void };

/** Task boxes that work while reading. Ticks gather for a moment and are saved as one commit. */
export function useTasks(page: ReadablePage, hasDraft: boolean): Tasks {
  const queryClient = useQueryClient();
  const [edited, setEdited] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const session = useRef<Promise<EditingSession> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const markdown = edited ?? page.markdown;

  const openSession = async () => {
    const { openEditingSession } = await import('../editing/open-editing-session.ts');
    return (await openEditingSession(queryClient, { kind: 'page', path: page.path })).session;
  };

  const save = async () => {
    clearTimeout(timer.current);
    if (session.current === null) return;
    const current = await session.current;
    if (!current.getState().dirty) return;
    setStatus('Saving…');
    const saved = await current.save(`Update tasks in ${page.title}`);
    if (saved && !current.getState().dirty) {
      session.current = null;
      setEdited(null);
      setStatus('Saved');
      setTimeout(() => setStatus((now) => (now === 'Saved' ? null : now)), SAVE_DELAY);
      void queryClient.invalidateQueries({ queryKey: orpc.tree.key() });
    } else if (saved) {
      timer.current = setTimeout(() => void save(), SAVE_DELAY);
    } else {
      session.current = null;
      setEdited(null);
      setStatus(null);
      await current.close();
      showToast({
        text: "Couldn't save the ticked tasks. They are kept as a draft of this page.",
        tone: 'danger',
        seconds: 10,
      });
    }
  };

  const apply = useEffectEvent((offset: number) => {
    if (hasDraft && session.current === null) {
      showToast({ text: 'Save or discard your unsaved changes first, then tick tasks here.' });
      return;
    }
    const next = toggleTask(markdown, offset);
    if (next === null) return;
    setEdited(next);
    setStatus('Saving soon…');
    session.current ??= openSession();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_DELAY);
    void session.current.then((current) => current.edit(next));
  });
  const toggle = useCallback((offset: number) => apply(offset), []);

  const saveNow = useEffectEvent(() => void save());
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveNow();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      saveNow();
    };
  }, []);

  return { markdown, status, toggle };
}
