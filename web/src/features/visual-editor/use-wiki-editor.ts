import type { Ctx } from '@milkdown/kit/ctx';
import type { EditorView } from '@milkdown/kit/prose/view';
import { editorViewCtx } from '@milkdown/kit/core';
import { Plugin, Selection } from '@milkdown/kit/prose/state';
import { type RefObject, useEffect, useRef, useState } from 'react';
import type { VisualEditorProps } from './visual-editor-props.ts';
import { createAlertView } from './alert-view.tsx';
import { type BlockType, createBlockTypes } from './block-types.ts';
import { createCodeBlockView } from './code-block-view.ts';
import { createWikiEditor } from './create-wiki-editor.ts';
import { createDetailsView } from './details-view.ts';
import { createEditingKeys } from './editing-keys.ts';
import { createHtmlBlockView } from './html-block-view.ts';
import { createImageOptionsPlugin } from './image-options-plugin.ts';
import { createImageUploads } from './image-uploads.tsx';
import { createImageView } from './image-view.ts';
import { createLinkEditorPlugin } from './link-editor-plugin.ts';
import { Portals } from './portals.ts';
import { createSlashMenuPlugin } from './slash-menu-plugin.ts';
import { findBlockIndex, scrollToBlock } from './visual-place.ts';
import { writeMarkdown } from './write-markdown.ts';
import { required } from './required.ts';

const WRITE_DELAY = 150;

export type WikiEditor = {
  ctx: Ctx;
  view: EditorView;
  blockTypes: BlockType[];
  chooseFromSlashMenu: (type: BlockType) => void;
  addImages: (files: File[]) => void;
};

/** Creates the editor in `host` for as long as the component is mounted. */
export function useWikiEditor(
  host: RefObject<HTMLElement | null>,
  props: VisualEditorProps,
  options: { className: string; pickImages: () => void; focusToolbar: () => void },
) {
  const latest = useRef({ props, options });
  useEffect(() => {
    latest.current = { props, options };
  });
  const [portals] = useState(() => new Portals());
  const [editor, setEditor] = useState<WikiEditor | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [, redraw] = useState<object>({});
  if (failure !== null) throw failure;

  useEffect(() => {
    const { source, autoFocus = false } = latest.current.props;
    const root = document.createElement('div');
    required(host.current).append(root);

    let unmounted = false;
    let written = source;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const write = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      const markdown = writeMarkdown(created.ctx, source);
      if (markdown === written) return;
      written = markdown;
      latest.current.props.onChange(markdown);
    };
    const writeSoon = () => {
      if (unmounted) return;
      clearTimeout(timer);
      timer = setTimeout(write, WRITE_DELAY);
    };

    const blockTypes = createBlockTypes(() => latest.current.options.pickImages());
    const uploads = createImageUploads(async (file) => {
      const uploaded = await latest.current.props.uploadImage(file);
      setTimeout(write);
      return uploaded;
    }, portals);
    const chooseFromSlashMenu = (type: BlockType) => {
      const { state, dispatch } = created.ctx.get(editorViewCtx);
      const { $from } = state.selection;
      const slash = $from.parent
        .textBetween(0, $from.parentOffset, '\n', '\uFFFC')
        .lastIndexOf('/');
      dispatch(state.tr.delete($from.start() + slash, $from.pos));
      type.apply(created.ctx);
    };
    const imageView = createImageView((url) => latest.current.props.resolveUrl(url));

    const created = createWikiEditor({
      root,
      source,
      attributes: {
        class: latest.current.options.className,
        'aria-label': 'Page content',
        'aria-description': 'Type / to insert. Press Escape and then Tab to leave the editor.',
      },
      nodeViews: {
        alert: createAlertView(portals),
        details: createDetailsView,
        html_block: createHtmlBlockView,
        code_block: createCodeBlockView,
        image: imageView,
        'image-block': imageView,
      },
      plugins: [
        () => createSlashMenuPlugin(blockTypes, chooseFromSlashMenu),
        () => createLinkEditorPlugin(),
        () => createImageOptionsPlugin(),
        (pluginCtx) => createEditingKeys(pluginCtx, () => latest.current.options.focusToolbar()),
        () => uploads.plugin,
        () =>
          new Plugin({
            view: () => ({
              update: (view, previous) => {
                redraw({});
                if (view.state.doc !== previous.doc) writeSoon();
              },
            }),
          }),
      ],
    });

    // Saving reads the last Markdown given, so a shortcut or a click must not outrun the delay.
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey) write();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', write, true);
    window.addEventListener('visibilitychange', write, true);

    const ready = created.create().then(
      () => {
        if (unmounted) return;
        const { ctx } = created;
        const view = ctx.get(editorViewCtx);
        setEditor({
          ctx,
          view,
          blockTypes,
          chooseFromSlashMenu,
          addImages: (files) => uploads.add(view, files, view.state.selection.$to),
        });
        const start = latest.current.props.start?.() ?? { line: 1, top: null };
        const block = start.line > 1 ? findBlockIndex(source, start.line) : 0;
        putCursorIn(view, block);
        if (autoFocus) view.focus();
        if (block > 0) scrollToBlock(view.dom, block, start.top);
      },
      (error: unknown) => {
        if (!unmounted) setFailure(error);
      },
    );

    return () => {
      write();
      unmounted = true;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', write, true);
      window.removeEventListener('visibilitychange', write, true);
      setEditor(null);
      void ready.then(() => created.destroy()).finally(() => root.remove());
    };
  }, [host, portals]);

  return { editor, portals };
}

/** Puts the cursor in the text of a block or after it, never on an image. */
function putCursorIn(view: EditorView, block: number): void {
  const { doc } = view.state;
  let pos = 0;
  for (let index = 0; index < Math.min(block, doc.childCount); index++)
    pos += doc.child(index).nodeSize;
  const selection = Selection.findFrom(doc.resolve(pos), 1, true);
  if (selection) view.dispatch(view.state.tr.setSelection(selection));
}
