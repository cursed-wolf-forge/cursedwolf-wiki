import { Button } from '#ui/button.tsx';
import { EmptyState } from '#ui/empty-state.tsx';
import { isUnreachable } from '../../lib/api.ts';

type LoadFailureProps = { title: string; error: Error; onRetry: () => void };

export function LoadFailure({ title, error, onRetry }: LoadFailureProps) {
  return (
    <EmptyState title={title} actions={<Button onClick={onRetry}>Retry</Button>}>
      {isUnreachable(error)
        ? 'Check that this device is on the tailnet, then try again.'
        : error.message}
    </EmptyState>
  );
}
