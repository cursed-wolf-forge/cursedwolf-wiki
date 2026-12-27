import { redoDepth, undoDepth } from '@codemirror/commands';
import { EditorSelection, type EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { type CSSProperties, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import * as z from 'zod/mini';
import { SegmentedControl } from '#ui/segmented-control.tsx';
import type { PageLocation } from '../../lib/page-links.ts';
import { usePhone } from '../../lib/use-media.ts';
import { useStored } from '../../lib/use-stored.ts';
import type { FoundPage } from '../editing/use-page-search.ts';
import { MarkdownView } from '../markdown/markdown-view.tsx';
import { useHtmlTree } from '../markdown/use-html-tree.ts';
import { applyFormat } from './format-commands.ts';
import { createImageUploads } from './image-uploads.ts';
import { LinkDialog } from './link-dialog.tsx';
import { toMarkdownSetup } from './markdown-setup.ts';
import styles from './raw-editor.module.css';
import { RawToolbar } from './raw-toolbar.tsx';
import { linkScrolling, readTopLine } from './scroll-sync.ts';
import { SplitHandle } from './split-handle.tsx';

const PREVIEW_DELAY = 150;

type RawEditorProps = {
  /** The body to start from. Mount again with a new key to replace it. */
  source: string;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<{ markdownPath: string }>;
  searchPages: (query: string) => FoundPage[];
  location: PageLocation;
  autoFocus: boolean;
  /** Read once, when the editor opens. */
  startLine: () => number;
  onTopLine: (line: number) => void;
};

export function RawEditor(props: RawEditorProps) {
  const { source, onChange, uploadImage, searchPages, location, autoFocus, startLine } = props;
  const host = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const editor = useRef<{ view: EditorView; addImages: (files: File[]) => void } | null>(null);
  const [previewed, setPreviewed] = useState(source);
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [split, setSplit] = useStored('raw-split', z.number(), 50);
  const [tools, setTools] = useState({ level: 0, canUndo: false, canRedo: false });
  const [linking, setLinking] = useState<string | null>(null);
  const phone = usePhone();
  const change = useEffectEvent(onChange);
  const reportTopLine = useEffectEvent(props.onTopLine);
  const upload = useEffectEvent(uploadImage);

  const startLink = () => {
    if (editor.current === null) return;
    const { view } = editor.current;
    const { from, to } = view.state.selection.main;
    setLinking(view.state.sliceDoc(from, to));
  };

  useEffect(() => {
    if (host.current === null || preview.current === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const images = createImageUploads((file) => upload(file));
    const view = new EditorView({
      parent: host.current,
      doc: source,
      extensions: [
        images.extension,
        Prec.high(
          keymap.of([
            {
              key: 'Mod-k',
              run: ({ state }) => {
                if (state.selection.main.empty) return false;
                setLinking(state.sliceDoc(state.selection.main.from, state.selection.main.to));
                return true;
              },
            },
            { key: 'Mod-b', run: (target) => wrap(target, '**') },
            { key: 'Mod-i', run: (target) => wrap(target, '_') },
            { key: 'Alt-F10', run: () => focusToolbar(root.current) },
          ]),
        ),
        toMarkdownSetup('Page content as Markdown'),
        EditorView.updateListener.of((update) => {
          if (update.docChanged || update.selectionSet) setTools(readTools(update.state));
          if (!update.docChanged) return;
          const markdown = update.state.doc.toString();
          change(markdown);
          clearTimeout(timer);
          timer = setTimeout(() => setPreviewed(markdown), PREVIEW_DELAY);
        }),
      ],
    });
    editor.current = {
      view,
      addImages: (files) => images.add(view, files, view.state.selection.main.head),
    };
    const line = view.state.doc.line(Math.min(view.state.doc.lines, Math.max(1, startLine())));
    view.dispatch({
      selection: EditorSelection.cursor(line.from),
      effects: EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 16 }),
    });
    setTools(readTools(view.state));
    if (autoFocus) view.focus();
    const unlink = linkScrolling(view, preview.current);
    const onScroll = () => reportTopLine(readTopLine(view));
    view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      unlink();
      view.destroy();
      editor.current = null;
    };
    // oxlint-disable-next-line react/exhaustive-deps -- the source is only where editing starts
  }, []);

  return (
    <div ref={root} className={styles.editor}>
      <div className={styles.bar}>
        {phone && (
          <div className={styles.tabs}>
            <SegmentedControl
              label="Show"
              value={tab}
              options={[
                { value: 'write', label: 'Write' },
                { value: 'preview', label: 'Preview' },
              ]}
              onChange={setTab}
            />
          </div>
        )}
        {(!phone || tab === 'write') && (
          <RawToolbar
            view={() => editor.current?.view ?? null}
            {...tools}
            onLink={startLink}
            onImages={(files) => editor.current?.addImages(files)}
          />
        )}
      </div>
      <div
        className={styles.panes}
        data-tab={phone ? tab : undefined}
        style={{ '--split': `${split}%` } as CSSProperties}
      >
        <div ref={host} className={styles.source} />
        {!phone && <SplitHandle split={split} onChange={setSplit} />}
        <div
          ref={preview}
          className={styles.preview}
          tabIndex={0}
          role="region"
          aria-label="Preview"
        >
          <Suspense>
            <Preview markdown={previewed} location={location} />
          </Suspense>
        </div>
      </div>
      {linking !== null && (
        <LinkDialog
          text={linking}
          searchPages={searchPages}
          onClose={() => setLinking(null)}
          onLink={({ address, text }) => {
            if (editor.current === null) return;
            const { view } = editor.current;
            view.dispatch(view.state.replaceSelection(`[${text}](${address})`));
            requestAnimationFrame(() => view.focus());
          }}
        />
      )}
    </div>
  );
}

function Preview({ markdown, location }: { markdown: string; location: PageLocation }) {
  const tree = useHtmlTree(markdown);
  if (markdown.trim() === '') return <p className={styles.empty}>The preview appears here.</p>;
  return <MarkdownView tree={tree} location={location} linksInNewTab />;
}

function wrap(view: EditorView, marker: string): boolean {
  applyFormat(view, { kind: 'wrap', marker });
  return true;
}

function focusToolbar(root: HTMLElement | null): boolean {
  root?.querySelector<HTMLElement>('[role="toolbar"] [tabindex="0"]')?.focus();
  return true;
}

/** What the toolbar shows for the cursor's place. */
function readTools(state: EditorState) {
  const line = state.doc.lineAt(state.selection.main.head);
  return {
    level: /^(#{1,6}) /.exec(line.text)?.[1]?.length ?? 0,
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
  };
}
