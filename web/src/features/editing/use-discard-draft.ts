import { useQueryClient } from '@tanstack/react-query';
import { api, orpc } from '../../lib/api.ts';
import { type EditTarget, toDraftQuery, toTargetKey } from './edit-target.ts';
import { localDrafts } from './local-drafts.ts';

/** Deletes a draft that no open editor holds. */
export function useDiscardDraft() {
  const queryClient = useQueryClient();
  return async (target: EditTarget) => {
    await api.draft.discard({ query: toDraftQuery(target) });
    await localDrafts.remove(toTargetKey(target));
    if (target.kind === 'page') {
      queryClient.setQueryData(
        orpc.page.get.queryKey({ input: { path: target.path } }),
        (page) => page && { ...page, draft: null },
      );
    }
    await queryClient.invalidateQueries({ queryKey: orpc.draft.key() });
  };
}
