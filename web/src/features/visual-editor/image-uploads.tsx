import type { Node, ResolvedPos } from '@milkdown/kit/prose/model';
import type { Transaction } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { Portals } from './portals.ts';
import type { VisualEditorProps } from './visual-editor-props.ts';
import { UploadCard } from './upload-card.tsx';
import { required } from './required.ts';

type Upload = {
  id: number;
  file: File;
  previewUrl: string;
  pos: number;
  /** Inside a table cell an image sits in the text. Elsewhere it is a block. */
  isInline: boolean;
  error: string | null;
};

type Meta =
  | { type: 'add'; uploads: Upload[] }
  | { type: 'status'; id: number; error: string | null }
  | { type: 'remove'; id: number };

const key = new PluginKey<Upload[]>('IMAGE_UPLOADS');
let lastId = 0;

/**
 * Takes pasted, dropped and picked images. An image that is uploading or has
 * failed is drawn over the document and is not in it, so it never reaches the
 * Markdown before it has an address.
 */
export function createImageUploads(
  uploadImage: VisualEditorProps['uploadImage'],
  portals: Portals,
) {
  const send = async (view: EditorView, upload: Upload) => {
    const outcome = await uploadImage(upload.file).then(
      ({ markdownPath }) => ({ markdownPath }),
      (error: unknown) => ({ message: error instanceof Error ? error.message : String(error) }),
    );
    const current = view.isDestroyed ? undefined : find(view, upload.id);
    if (!current) return;
    if ('message' in outcome) {
      const meta: Meta = { type: 'status', id: upload.id, error: outcome.message };
      view.dispatch(view.state.tr.setMeta(key, meta));
      return;
    }
    const { nodes } = view.state.schema;
    const type = current.isInline ? required(nodes.image) : required(nodes['image-block']);
    finish(view, current, type.create({ src: outcome.markdownPath, alt: '' }));
  };

  const add = (view: EditorView, files: File[], $pos: ResolvedPos) => {
    const place = placeFor($pos);
    const uploads = files.map((file) => ({
      id: ++lastId,
      file,
      previewUrl: URL.createObjectURL(file),
      ...place,
      error: null,
    }));
    view.dispatch(view.state.tr.setMeta(key, { type: 'add', uploads } satisfies Meta));
    for (const upload of uploads) void send(view, upload);
  };

  const card = (view: EditorView, upload: Upload) => (
    <UploadCard
      name={upload.file.name}
      previewUrl={upload.previewUrl}
      error={upload.error}
      onRetry={() => {
        const meta: Meta = { type: 'status', id: upload.id, error: null };
        view.dispatch(view.state.tr.setMeta(key, meta));
        void send(view, upload);
      }}
      onRemove={() => {
        finish(view, required(find(view, upload.id)), null);
        view.focus();
      }}
    />
  );

  const cards = new Map<number, { dom: HTMLElement; portal: ReturnType<Portals['mount']> }>();
  const plugin = new Plugin<Upload[]>({
    key,
    state: { init: () => [], apply },
    view: () => ({
      update: (view, previous) => {
        const uploads = required(key.getState(view.state));
        if (uploads === key.getState(previous)) return;
        for (const [id, { portal }] of cards) {
          const upload = uploads.find((candidate) => candidate.id === id);
          if (upload) {
            portal.update(card(view, upload));
          } else {
            portal.unmount();
            cards.delete(id);
          }
        }
      },
      destroy: () => cards.forEach(({ portal }) => portal.unmount()),
    }),
    props: {
      decorations: (state) =>
        DecorationSet.create(
          state.doc,
          required(key.getState(state)).map((upload) =>
            Decoration.widget(
              upload.pos,
              (view) => {
                const known = cards.get(upload.id);
                if (known) return known.dom;
                const dom = document.createElement(upload.isInline ? 'span' : 'div');
                dom.contentEditable = 'false';
                cards.set(upload.id, { dom, portal: portals.mount(dom, card(view, upload)) });
                return dom;
              },
              { key: `upload-${upload.id}`, side: 1, stopEvent: () => true },
            ),
          ),
        ),
      handlePaste: (view, event) => {
        const files = imagesIn(event.clipboardData);
        // A spreadsheet copies its cells as HTML with a picture of them beside it.
        const hasText = event.clipboardData?.getData('text/html').replace(/<[^>]*>|\s/g, '');
        if (files.length === 0 || hasText) return false;
        add(view, files, view.state.selection.$to);
        return true;
      },
      handleDrop: (view, event) => {
        const files = imagesIn(event.dataTransfer);
        if (files.length === 0) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const pos = at?.pos ?? view.state.selection.to;
        add(view, files, view.state.doc.resolve(pos));
        return true;
      },
    },
  });

  return { plugin, add };
}

function apply(tr: Transaction, uploads: Upload[]): Upload[] {
  const meta = tr.getMeta(key) as Meta | undefined;
  const removedAt = meta?.type === 'remove' ? uploads.findIndex(({ id }) => id === meta.id) : -1;
  if (!meta && (!tr.docChanged || uploads.length === 0)) return uploads;

  // Images that were added after a finished one stay below it.
  const moved = uploads.map((upload, index) => ({
    ...upload,
    pos: tr.mapping.map(upload.pos, removedAt >= 0 && index < removedAt ? -1 : 1),
  }));
  switch (meta?.type) {
    case 'add':
      return [...moved, ...meta.uploads];
    case 'status':
      return moved.map((upload) =>
        upload.id === meta.id ? { ...upload, error: meta.error } : upload,
      );
    case 'remove':
      return moved.filter(({ id }) => id !== meta.id);
    default:
      return moved;
  }
}

function find(view: EditorView, id: number): Upload | undefined {
  return required(key.getState(view.state)).find((upload) => upload.id === id);
}

function finish(view: EditorView, upload: Upload, node: Node | null): void {
  const { tr } = view.state;
  const meta: Meta = { type: 'remove', id: upload.id };
  if (node) tr.insert(upload.pos, node);
  view.dispatch(tr.setMeta(key, meta));
  URL.revokeObjectURL(upload.previewUrl);
}

function placeFor($pos: ResolvedPos): { pos: number; isInline: boolean } {
  for (let depth = $pos.depth; depth > 0; depth--)
    if ($pos.node(depth).type.spec.tableRole) return { pos: $pos.pos, isInline: true };

  for (let depth = $pos.depth; depth > 0; depth--) {
    const parent = $pos.node(depth - 1);
    const index = $pos.indexAfter(depth - 1);
    const block = required($pos.doc.type.schema.nodes['image-block']);
    if (!parent.canReplaceWith(index, index, block)) continue;
    // An empty line stays below the image, with the cursor in it.
    const isEmptyLine = $pos.node(depth).type.name === 'paragraph' && !$pos.node(depth).childCount;
    return { pos: isEmptyLine ? $pos.before(depth) : $pos.after(depth), isInline: false };
  }
  return { pos: $pos.pos, isInline: false };
}

function imagesIn(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter(({ type }) => type.startsWith('image/'));
}
