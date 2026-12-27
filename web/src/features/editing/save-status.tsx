import styles from './save-status.module.css';
import type { EditingState } from './editing-session.ts';

type SaveStatusProps = { state: EditingState; online: boolean };

export function SaveStatus({ state, online }: SaveStatusProps) {
  const status = toStatus(state, online);
  return (
    <span role="status" title={status} className={styles.status}>
      {status}
    </span>
  );
}

function toStatus({ save, uploads, dirty, draft }: EditingState, online: boolean): string {
  if (uploads > 0) return uploads === 1 ? 'Uploading image…' : `Uploading ${uploads} images…`;
  if (save.kind === 'saving') return 'Saving…';
  if (save.kind === 'saved' && !dirty) return 'Saved';
  if (!dirty) return '';
  if (!online) return 'Offline';
  switch (draft) {
    case 'pending':
    case 'none':
      return 'Draft saving…';
    case 'server':
      return 'Draft saved';
    case 'device':
      return 'Draft kept on this device';
    case 'lost':
      return 'Draft not kept';
    default:
      return draft satisfies never;
  }
}
