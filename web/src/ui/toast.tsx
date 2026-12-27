import { X } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { IconButton } from './button.tsx';
import styles from './toast.module.css';

type Toast = {
  text: string;
  action?: { label: string; run: () => void };
  tone?: 'danger';
  seconds?: number;
};

let current: (Toast & { id: number }) | null = null;
let count = 0;
const listeners = new Set<() => void>();

export function showToast(toast: Toast): void {
  count += 1;
  setToast({ ...toast, id: count });
}

export function Toaster() {
  const toast = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (toast === null) return;
    const seconds = toast.seconds ?? (toast.action === undefined ? 4 : 8);
    const timer = setTimeout(() => setToast(null), seconds * 1000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div className={styles.region} role={toast?.tone === 'danger' ? 'alert' : 'status'}>
      {toast !== null && (
        <div key={toast.id} className={styles.toast}>
          <span>{toast.text}</span>
          {toast.action !== undefined && (
            <button
              type="button"
              className={styles.action}
              onClick={() => {
                toast.action?.run();
                setToast(null);
              }}
            >
              {toast.action.label}
            </button>
          )}
          <IconButton label="Dismiss" className={styles.dismiss} onClick={() => setToast(null)}>
            <X size={16} aria-hidden />
          </IconButton>
        </div>
      )}
    </div>
  );
}

function setToast(toast: typeof current): void {
  current = toast;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
