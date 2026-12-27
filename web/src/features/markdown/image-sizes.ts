import * as z from 'zod/mini';
import { loadStored, saveStored } from '../../lib/stored.ts';

const LIMIT = 500;

const sizesSchema = z.record(z.string(), z.object({ width: z.number(), height: z.number() }));

/** Remembered from the last visit, so the page keeps the image's place while it loads. */
export function loadImageSize(url: string): { width: number; height: number } | undefined {
  return loadStored('image-sizes', sizesSchema, {})[url];
}

export function saveImageSize(url: string, image: HTMLImageElement): void {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const sizes = loadStored('image-sizes', sizesSchema, {});
  if (width === 0 || (sizes[url]?.width === width && sizes[url]?.height === height)) return;
  const entries = Object.entries({ ...sizes, [url]: { width, height } });
  saveStored('image-sizes', Object.fromEntries(entries.slice(-LIMIT)));
}
