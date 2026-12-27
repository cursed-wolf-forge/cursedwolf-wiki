import { type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import styles from './image-uploads.module.css';

type Upload = (file: File) => Promise<{ markdownPath: string }>;

type Placeholder = { id: number; file: File; error: string | null };

const setPlaceholder = StateEffect.define<{ at: number; placeholder: Placeholder }>({
  map: (value, change) => ({ ...value, at: change.mapPos(value.at) }),
});
const removePlaceholder = StateEffect.define<number>();

let count = 0;

/** Shows each image where it will go while it uploads. The text gets a link only once it has one. */
export function createImageUploads(upload: Upload): {
  extension: Extension;
  add: (view: EditorView, files: File[], at: number) => void;
} {
  const field = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update: (current, transaction) => {
      let placeholders = current.map(transaction.changes);
      for (const effect of transaction.effects) {
        if (effect.is(removePlaceholder)) {
          placeholders = placeholders.update({
            filter: (_from, _to, { spec }) => spec.id !== effect.value,
          });
        }
        if (effect.is(setPlaceholder)) {
          const { at, placeholder } = effect.value;
          const widget = new UploadWidget(placeholder, (view) => void send(view, placeholder));
          const decoration = Decoration.widget({ widget, id: placeholder.id, side: 1 });
          placeholders = placeholders.update({
            filter: (_from, _to, { spec }) => spec.id !== placeholder.id,
            add: [decoration.range(at)],
          });
        }
      }
      return placeholders;
    },
    provide: (self) => EditorView.decorations.from(self),
  });

  const find = (view: EditorView, id: number): number | null => {
    const cursor = view.state.field(field).iter();
    while (cursor.value !== null) {
      if (cursor.value.spec.id === id) return cursor.from;
      cursor.next();
    }
    return null;
  };

  const send = async (view: EditorView, placeholder: Placeholder) => {
    const { id, file } = placeholder;
    const show = (error: string | null) => {
      const at = find(view, id);
      if (at !== null) {
        const effects = setPlaceholder.of({ at, placeholder: { id, file, error } });
        view.dispatch({ effects });
      }
    };
    show(null);
    try {
      const { markdownPath } = await upload(file);
      const at = find(view, id);
      if (at === null) return;
      const alt = toAltText(file);
      // Beside a paragraph rather than inside its text, an image stands on its own.
      const line = view.state.doc.lineAt(at);
      const alone = line.text.trim() === '';
      const before = !alone && at === line.to ? '\n\n' : '';
      const after = !alone && at === line.from ? '\n\n' : '';
      const textStart = at + before.length + 2;
      const wasThere = view.state.selection.main.empty && view.state.selection.main.head === at;
      view.dispatch({
        changes: { from: at, insert: `${before}![${alt}](${markdownPath})${after}` },
        effects: removePlaceholder.of(id),
        // Selected, so a description can be typed over it, unless the person has moved on.
        ...(wasThere && { selection: { anchor: textStart, head: textStart + alt.length } }),
      });
    } catch (error) {
      show(error instanceof Error ? error.message : 'The upload stopped.');
    }
  };

  const add = (view: EditorView, files: File[], at: number) => {
    for (const file of files) {
      count += 1;
      const placeholder = { id: count, file, error: null };
      view.dispatch({ effects: setPlaceholder.of({ at, placeholder }) });
      void send(view, placeholder);
    }
  };

  const extension = [
    field,
    EditorView.domEventHandlers({
      paste: (event, view) => {
        const files = listImages(event.clipboardData);
        if (files.length === 0) return false;
        event.preventDefault();
        add(view, files, view.state.selection.main.head);
        return true;
      },
      drop: (event, view) => {
        const files = listImages(event.dataTransfer);
        if (files.length === 0) return false;
        event.preventDefault();
        const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
        add(view, files, at ?? view.state.selection.main.head);
        return true;
      },
    }),
  ];
  return { extension, add };
}

class UploadWidget extends WidgetType {
  constructor(
    private readonly placeholder: Placeholder,
    private readonly retry: (view: EditorView) => void,
  ) {
    super();
  }

  override eq(other: UploadWidget): boolean {
    return other.placeholder === this.placeholder;
  }

  override toDOM(view: EditorView): HTMLElement {
    const { id, file, error } = this.placeholder;
    const card = document.createElement('span');
    card.className = `${styles.card} ${error === null ? '' : styles.failed}`;
    const image = document.createElement('img');
    image.src = URL.createObjectURL(file);
    image.alt = '';
    image.addEventListener('load', () => URL.revokeObjectURL(image.src), { once: true });
    image.addEventListener('error', () => image.remove(), { once: true });
    const text = document.createElement('span');
    text.setAttribute('role', error === null ? 'status' : 'alert');
    text.textContent =
      error === null ? `Uploading ${file.name}…` : `Couldn't upload ${file.name}. ${error}`;
    card.append(image, text);
    if (error !== null) {
      card.append(
        toButton('Retry', () => this.retry(view)),
        toButton('Remove', () => view.dispatch({ effects: removePlaceholder.of(id) })),
      );
    }
    return card;
  }
}

function toButton(label: string, run: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', run);
  return button;
}

function listImages(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'));
}

/** The file name as words, or a plain word for names that say nothing. */
function toAltText({ name }: File): string {
  const words = name
    .replace(/\.[^.]*$/, '')
    .replace(/[-_[\]\s]+/g, ' ')
    .trim();
  return /^(image|img|dsc|screenshot|pxl)?[ \d]*$/i.test(words) ? 'Describe this image' : words;
}
