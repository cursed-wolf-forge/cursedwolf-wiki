import * as z from 'zod/mini';
import { loadStored, saveStored } from '../../lib/stored.ts';

const pathsSchema = z.array(z.string());

export function loadRecentPages(): string[] {
  return loadStored('recent', pathsSchema, []);
}

export function saveRecentPage(path: string): void {
  saveStored('recent', [path, ...loadRecentPages().filter((other) => other !== path)].slice(0, 9));
}
