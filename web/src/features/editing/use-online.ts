import { useSyncExternalStore } from 'react';

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

/** A wiki on this computer needs no network, so there it always counts as online. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => isLocal || navigator.onLine);
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}
