import type { ErrorComponentProps } from '@tanstack/react-router';
import { Button } from '#ui/button.tsx';
import { EmptyState } from '#ui/empty-state.tsx';
import styles from './error-screen.module.css';

export function ErrorScreen({ error }: ErrorComponentProps) {
  return (
    <main className={styles.screen}>
      <EmptyState
        title="Something in the wiki stopped working."
        actions={
          <Button look="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        }
      >
        <p>Drafts are kept on this device, so reloading is safe.</p>
        <details>
          <summary>Details</summary>
          <p>{error instanceof Error ? error.message : String(error)}</p>
        </details>
      </EmptyState>
    </main>
  );
}
