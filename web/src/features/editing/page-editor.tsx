import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import * as z from 'zod/mini';
import { Button } from '#ui/button.tsx';
import { SegmentedControl } from '#ui/segmented-control.tsx';
import { Skeleton } from '#ui/skeleton.tsx';
import { showToast } from '#ui/toast.tsx';
import { VisuallyHidden } from '#ui/visually-hidden.tsx';
import { orpc } from '../../lib/api.ts';
import { type PageLocation, resolveFileUrl, toTabUrl } from '../../lib/page-links.ts';
import { pageOptions } from '../../lib/queries.ts';
import { usePhone } from '../../lib/use-media.ts';
import { useShortcut } from '../../lib/use-shortcut.ts';
import { useStored } from '../../lib/use-stored.ts';
import { RawEditor } from '../raw-editor/raw-editor.tsx';
import { ScreenHeader } from '../shell/screen-header.tsx';
import { findUnintendedChanges } from '../visual-editor/find-unintended-changes.ts';
import { findVisualRisks } from '../visual-editor/find-visual-risks.ts';
import { readVisualPlace } from '../visual-editor/visual-place.ts';
import { ConflictScreen } from './conflict-screen.tsx';
import { DiscardDialog } from './discard-dialog.tsx';
import { EditMenu } from './edit-menu.tsx';
import { EditNotices } from './edit-notices.tsx';
import type { EditingSession } from './editing-session.ts';
import { readTitle, setBody, setTitle, splitFrontMatter } from './front-matter.ts';
import type { OpenedSession } from './open-editing-session.ts';
import styles from './page-editor.module.css';
import { type Place, rememberPlace, takePlace } from './reading-place.ts';
import { ReformatDialog } from './reformat-dialog.tsx';
import { SaveButton } from './save-button.tsx';
import { SaveStatus } from './save-status.tsx';
import { TitleField } from './title-field.tsx';
import { toImageUpload } from './to-image-upload.ts';
import { useOnline } from './use-online.ts';
import { usePageSearch } from './use-page-search.ts';

const VisualEditor = lazy(() =>
  import('../visual-editor/visual-editor.tsx').then((module) => ({ default: module.VisualEditor })),
);

const modeSchema = z.enum(['visual', 'markdown']);

export type EditMode = z.infer<typeof modeSchema>;

type PageEditorProps = Omit<OpenedSession, 'session'> & { session: EditingSession };

export function PageEditor({ session, continuedFrom, other }: PageEditorProps) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const { target, markdown, dirty, save, uploads, revision } = state;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const online = useOnline();
  const phone = usePhone();
  const { frontMatter, body } = splitFrontMatter(markdown);
  const title = readTitle(markdown);
  const isNew = target.kind === 'new';
  const path = isNew ? toNewPath(target.parent) : target.path;

  const [preferred, setPreferred] = useStored('edit-mode', modeSchema, 'visual');
  const [risks] = useState(() => findVisualRisks(body));
  const [mode, setMode] = useState<EditMode>(risks.length > 0 ? 'markdown' : preferred);
  const [keepOriginals, setKeepOriginals] = useStored('keep-original-images', z.boolean(), false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [asking, setAsking] = useState<'discard' | 'reformat' | null>(null);
  const [firstPlace] = useState(() => takePlace(path));
  // Where the text is on screen, in lines of the file. The next editor to open starts there.
  const place = useRef(firstPlace);
  const content = useRef<HTMLDivElement>(null);
  const editorKey = `${mode}:${revision}`;
  // What the open editor started from, to tell its own rewriting from the person's edits.
  const [opened, setOpened] = useState({ key: editorKey, body });
  if (opened.key !== editorKey) setOpened({ key: editorKey, body });

  const draftId = isNew ? target.draftId : null;
  const location: PageLocation = useMemo(
    () => (draftId === null ? { path } : { path, draftId }),
    [path, draftId],
  );
  const searchPages = usePageSearch(path);
  const uploadImage = useMemo(
    () => toImageUpload(session, { keepOriginals }),
    [session, keepOriginals],
  );
  const resolveUrl = useCallback((url: string) => resolveFileUrl(location, url), [location]);
  const toLinkTab = useCallback((href: string) => toTabUrl(location, href), [location]);
  const editBody = useCallback(
    (next: string) => session.edit(setBody(session.getState().markdown, next)),
    [session],
  );
  const latest = useQuery({ ...pageOptions(isNew ? '' : target.path), enabled: !isNew }).data;

  const blocked =
    (uploads > 0 ? 'Waiting for images to upload' : null) ??
    (online ? null : 'You are offline. Save once you are connected again.') ??
    (dirty ? null : 'Nothing has changed since the last save');

  /** Markdown reports its place as it scrolls. The visual editor is asked before it goes away. */
  const updatePlace = (): Place => {
    const editor = content.current?.querySelector('[contenteditable="true"]');
    if (mode === 'visual' && editor) {
      const file = splitFrontMatter(session.getState().markdown);
      const { line, top } = readVisualPlace(editor, file.body);
      place.current = { line: line === 1 ? 1 : line + countLines(file.frontMatter), top };
    }
    return place.current;
  };

  const close = async () => {
    const wasDirty = session.getState().dirty;
    if (!isNew) rememberPlace(path, updatePlace());
    const back = isNew ? target.parent : path;
    if (wasDirty) {
      showToast({
        text: "Draft kept. It isn't in the wiki until you save it.",
        action: {
          label: 'Continue editing',
          run: () =>
            void navigate(
              isNew
                ? { to: '/$', params: { _splat: '_new' }, search: { draft: target.draftId } }
                : { to: '/$', params: { _splat: path }, search: { edit: true } },
            ),
        },
      });
    }
    await navigate({ to: '/$', params: { _splat: back }, resetScroll: isNew });
  };

  const finishSave = async (then: 'stay' | 'close', saved: boolean) => {
    if (!saved) return;
    void queryClient.invalidateQueries({ queryKey: orpc.tree.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.draft.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.history.key() });
    const now = session.getState();
    if (now.target.kind !== 'page') return;
    const shouldClose = then === 'close' && !now.dirty;
    if (shouldClose) showToast({ text: 'Saved', seconds: 3 });
    if (!shouldClose && !isNew) return;
    if (shouldClose) rememberPlace(now.target.path, place.current);
    await navigate({
      to: '/$',
      params: { _splat: now.target.path },
      search: shouldClose ? {} : { edit: true },
      replace: isNew,
      // A first save only changes the address, and the page being read finds its own place.
      resetScroll: false,
    });
  };

  const runSave = async (then: 'stay' | 'close', note?: string) => {
    if (then === 'close' && !dirty && save.kind !== 'saving') {
      await close();
      return;
    }
    if (blocked !== null || save.kind === 'saving') return;
    if (title !== null && title.trim() === '') {
      setTitleError('Enter a title for the page, then save.');
      return;
    }
    const isRewritten = mode === 'visual' && findUnintendedChanges(opened.body, body).length > 0;
    if (isRewritten && asking !== 'reformat') {
      setAsking('reformat');
      return;
    }
    setAsking(null);
    updatePlace();
    await finishSave(then, await session.save(note));
  };

  const switchMode = (next: EditMode) => {
    if (uploads > 0) {
      showToast({ text: 'Switch editors once the images have finished uploading.' });
      return;
    }
    updatePlace();
    setPreferred(next);
    setMode(next);
  };

  useShortcut({ key: 's', mod: true, first: true }, () => void runSave('stay'));
  useShortcut({ key: 'enter', mod: true, first: true }, () => void runSave('close'));
  useShortcut({ key: 'm', mod: true, shift: true, first: true }, () =>
    switchMode(mode === 'visual' ? 'markdown' : 'visual'),
  );

  useEffect(() => {
    const flush = () => void session.flush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', flush);
    };
  }, [session]);
  useEffect(() => {
    document.title = `Editing ${title || 'new page'} · Cursed Wolf Wiki`;
  }, [title]);

  if (save.kind === 'conflict') {
    return (
      <ConflictScreen
        path={path}
        title={title ?? ''}
        theirs={save.current}
        yours={markdown}
        onResolve={async (result) => finishSave('close', await session.resolveConflict(result))}
        onReturn={session.returnToEditing}
      />
    );
  }

  return (
    <>
      <ScreenHeader
        path={path}
        title={phone ? '' : title || (isNew ? 'New page' : 'Untitled')}
        {...(isNew && { parent: target.parent })}
      >
        <SaveStatus state={state} online={online} />
        {!phone && <ModeSwitch mode={mode} onChange={switchMode} />}
        <Button onClick={() => void close()}>Close</Button>
        <SaveButton
          saving={save.kind === 'saving'}
          blocked={blocked}
          placeholder={isNew ? `Create ${title}` : `Update ${title}`}
          onSave={(note) => void runSave('close', note)}
        />
        <EditMenu
          mode={phone ? { value: mode, onChange: switchMode } : null}
          keepOriginals={keepOriginals}
          onKeepOriginalsChange={setKeepOriginals}
          canDiscard={dirty}
          onDiscard={() => setAsking('discard')}
        />
      </ScreenHeader>
      <main id="content" className={styles.screen} data-mode={mode}>
        <h1>
          <VisuallyHidden>Editing {title || (isNew ? 'New page' : 'Untitled')}</VisuallyHidden>
        </h1>
        <EditNotices
          session={session}
          online={online}
          risks={mode === 'markdown' ? risks : []}
          onUseVisual={() => setMode('visual')}
          continuedFrom={continuedFrom}
          other={other}
          latest={latest}
          onRetry={() => void runSave('stay')}
        />
        <div className={styles.title}>
          <TitleField
            title={title ?? ''}
            autoFocus={isNew}
            error={
              title === null
                ? "The settings at the top of this file can't be read. Fix them on GitHub."
                : titleError
            }
            onChange={(next) => {
              if (title === null) return;
              setTitleError(null);
              session.edit(setTitle(session.getState().markdown, next));
            }}
            onLeave={() =>
              content.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus()
            }
          />
        </div>
        <div ref={content} className={styles.content}>
          {mode === 'visual' ? (
            <Suspense fallback={<Skeleton lines={9} />}>
              <VisualEditor
                key={editorKey}
                source={body}
                onChange={editBody}
                uploadImage={uploadImage}
                resolveUrl={resolveUrl}
                toTabUrl={toLinkTab}
                searchPages={searchPages}
                autoFocus={!isNew}
                start={() => ({
                  line: place.current.line - countLines(frontMatter),
                  top: place.current.top,
                })}
              />
            </Suspense>
          ) : (
            <RawEditor
              key={editorKey}
              source={body}
              onChange={editBody}
              uploadImage={uploadImage}
              searchPages={searchPages}
              location={location}
              autoFocus={!isNew}
              startLine={() => place.current.line - countLines(frontMatter)}
              onTopLine={(line) => {
                place.current = { line: line + countLines(frontMatter), top: null };
              }}
            />
          )}
        </div>
      </main>
      {asking === 'discard' && (
        <DiscardDialog
          busy={false}
          onClose={() => setAsking(null)}
          onDiscard={async () => {
            setAsking(null);
            if (!isNew) {
              queryClient.setQueryData(
                pageOptions(target.path).queryKey,
                (page) => page && { ...page, draft: null },
              );
            }
            const discarded = session.discard();
            await navigate({ to: '/$', params: { _splat: isNew ? target.parent : path } });
            await discarded;
            await queryClient.invalidateQueries({ queryKey: orpc.draft.key() });
            showToast({ text: 'Changes discarded' });
          }}
        />
      )}
      {asking === 'reformat' && (
        <ReformatDialog
          changes={findUnintendedChanges(opened.body, body)}
          onSave={() => void runSave('close')}
          onEditMarkdown={() => {
            setAsking(null);
            setMode('markdown');
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

type ModeSwitchProps = { mode: EditMode; onChange: (mode: EditMode) => void };

function ModeSwitch({ mode, onChange }: ModeSwitchProps) {
  return (
    <SegmentedControl
      label="Editor"
      value={mode}
      options={[
        { value: 'visual', label: 'Visual' },
        { value: 'markdown', label: 'Markdown' },
      ]}
      onChange={onChange}
    />
  );
}

function toNewPath(parent: string): string {
  return parent === '' ? 'new-page' : `${parent}/new-page`;
}

function countLines(text: string): number {
  return text.split('\n').length - 1;
}
