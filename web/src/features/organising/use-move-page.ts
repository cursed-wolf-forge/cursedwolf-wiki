import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { showToast } from '#ui/toast.tsx';
import type { TreePage } from '../../contract/contract.ts';
import { api, orpc } from '../../lib/api.ts';
import { toParentPath } from '../../lib/page-links.ts';
import { moveLocalDrafts } from '../editing/local-drafts.ts';
import { buildTree, isInside, listChildren } from '../page-tree/build-tree.ts';

type Move = { path: string; parent: string; title?: string; order?: number };

/** Moves or renames a page, follows it if it is on screen, and offers to undo. */
export function useMovePage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const move = useMutation({
    mutationFn: async ({ path, ...body }: Move & { undoes?: boolean }) =>
      api.page.move({ query: { path }, body: toBody(body) }),
    onSuccess: async ({ page, linksUpdated }, { path, title, undoes }) => {
      const pages = queryClient.getQueryData(orpc.tree.get.queryKey())?.pages ?? [];
      const undo = undoes === true ? null : toUndo(pages, path, page.path, title !== undefined);
      await moveLocalDrafts(path, page.path);
      queryClient.removeQueries({ queryKey: orpc.page.get.key() });
      queryClient.setQueryData(orpc.page.get.queryKey({ input: { path: page.path } }), page);
      const current = pathname.slice(1);
      if (isInside(current, path)) {
        const next = page.path + current.slice(path.length);
        await navigate({ to: '/$', params: { _splat: next }, replace: true });
      }
      await queryClient.invalidateQueries({ queryKey: orpc.tree.key() });
      const done =
        undoes === true ? 'Undone.' : title === undefined ? 'Page moved.' : 'Page renamed.';
      const links =
        linksUpdated === 0
          ? ''
          : ` Links updated on ${linksUpdated} ${linksUpdated === 1 ? 'page' : 'pages'}.`;
      showToast({
        text: done + links,
        ...(undo !== null && { action: { label: 'Undo', run: () => move.mutate(undo) } }),
      });
    },
    onError: (error, { title }) => {
      const what = title === undefined ? 'move' : 'rename';
      showToast({
        text: `Couldn't ${what} the page. ${error.message}`,
        tone: 'danger',
        seconds: 10,
      });
    },
  });
  return move;
}

function toBody({ parent, title, order }: Omit<Move, 'path'>) {
  return {
    parent,
    ...(title !== undefined && { title }),
    ...(order !== undefined && { order }),
  };
}

function toUndo(
  pages: TreePage[],
  from: string,
  to: string,
  renamed: boolean,
): (Move & { undoes: true }) | null {
  const page = pages.find((candidate) => candidate.path === from);
  if (page === undefined) return null;
  const parent = toParentPath(from);
  const order = listChildren(buildTree(pages), parent).findIndex(
    (sibling) => sibling.path === from,
  );
  return { path: to, parent, order, undoes: true, ...(renamed && { title: page.title }) };
}
