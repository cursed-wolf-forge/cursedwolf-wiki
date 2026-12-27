import type { Draft } from '../../contract/contract.ts';
import type { LocalDraft } from './local-drafts.ts';

type ChosenDraft = { from: 'device'; draft: LocalDraft } | { from: 'server'; draft: Draft };

/**
 * Picks the draft to continue. `other` is set when this device and the server hold different texts
 * that were each typed on their own, so neither is an older copy of the one chosen.
 */
export function chooseDraft(
  local: LocalDraft | null,
  server: Draft | null,
): { chosen: ChosenDraft; other: LocalDraft | Draft | null } | null {
  if (local === null) {
    return server === null ? null : { chosen: { from: 'server', draft: server }, other: null };
  }
  const device: ChosenDraft = { from: 'device', draft: local };
  if (server === null || server.markdown === local.markdown) return { chosen: device, other: null };
  if (local.serverSavedAt !== null && server.savedAt <= local.serverSavedAt) {
    return { chosen: device, other: null };
  }
  if (local.synced) return { chosen: { from: 'server', draft: server }, other: null };
  return server.savedAt > local.savedAt
    ? { chosen: { from: 'server', draft: server }, other: local }
    : { chosen: device, other: server };
}
