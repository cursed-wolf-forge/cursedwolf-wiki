import * as z from 'zod/mini';
import { loadStored, saveStored } from '../../lib/stored.ts';
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

/** Whether E and ? act as shortcuts. People who dictate or rest a hand on the keys turn them off. */
export function useSingleKeys(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, () => loadStored('single-keys', z.boolean(), true));
  return [on, setSingleKeys];
}

function setSingleKeys(on: boolean): void {
  saveStored('single-keys', on);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
