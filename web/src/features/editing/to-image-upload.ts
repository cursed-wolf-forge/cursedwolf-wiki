import { api } from '../../lib/api.ts';
import type { EditingSession } from './editing-session.ts';
import { toDraftQuery } from './edit-target.ts';

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_WIDTH = 2000;
const RESIZABLE = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Sends images to the page being edited. Save waits until they have arrived. */
export function toImageUpload(
  session: EditingSession,
  { keepOriginals }: { keepOriginals: boolean },
): (file: File) => Promise<{ markdownPath: string }> {
  return (file) => session.trackUpload(upload(session, keepOriginals ? file : null, file));
}

async function upload(
  session: EditingSession,
  original: File | null,
  file: File,
): Promise<{ markdownPath: string }> {
  const body = original ?? (await shrink(file));
  if (body.size > MAX_BYTES) {
    throw new Error('It is larger than 20 MB. Choose a smaller image.');
  }
  const { markdownPath } = await api.file.upload({
    query: { ...toDraftQuery(session.getState().target), name: toFileName(file) },
    body,
  });
  return { markdownPath };
}

async function shrink(file: File): Promise<Blob> {
  if (!RESIZABLE.has(file.type)) return file;
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('It is damaged, or not an image this browser can open.');
  });
  if (image.width <= MAX_WIDTH) return file;
  const canvas = document.createElement('canvas');
  canvas.width = MAX_WIDTH;
  canvas.height = Math.round((image.height * MAX_WIDTH) / image.width);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const { promise, resolve } = Promise.withResolvers<Blob | null>();
  canvas.toBlob(resolve, file.type, 0.85);
  const smaller = await promise;
  return smaller !== null && smaller.size < file.size ? smaller : file;
}

/** Pasted screenshots are all called image.png, so they get the time as a name instead. */
function toFileName({ name }: File): string {
  const [, stem = 'image', extension = 'png'] = /^(.*?)\.([a-z0-9]+)$/i.exec(name) ?? [];
  const slug = stem
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const isGeneric = slug === '' || slug === 'image';
  const time = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  return `${isGeneric ? `image-${time}` : slug}.${extension.toLowerCase()}`;
}
