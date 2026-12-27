import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { Button } from '#ui/button.tsx';
import { Dialog } from '#ui/dialog.tsx';
import { Notice } from '#ui/notice.tsx';
import { showToast } from '#ui/toast.tsx';
import { api, orpc } from '../../lib/api.ts';
import { toParentPath } from '../../lib/page-links.ts';
import { useTree } from '../../lib/queries.ts';
import { countDescendants, isInside } from '../page-tree/build-tree.ts';

type DeleteDialogProps = { path: string; onClose: () => void };

export function DeleteDialog({ path, onClose }: DeleteDialogProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const pages = useTree().data?.pages ?? [];
  const title = pages.find((page) => page.path === path)?.title ?? path;
  const inside = countDescendants(pages, path);
  const what = inside === 0 ? 'page' : `${inside + 1} pages`;

  const remove = useMutation({
    mutationFn: () => api.page.remove({ query: { path } }),
    onSuccess: async ({ deleted }) => {
      onClose();
      if (isInside(pathname.slice(1), path)) {
        await navigate({ to: '/$', params: { _splat: toParentPath(path) }, replace: true });
      }
      queryClient.removeQueries({ queryKey: orpc.page.get.key() });
      await queryClient.invalidateQueries({ queryKey: orpc.tree.key() });
      showToast({ text: deleted === 1 ? `Deleted "${title}".` : `Deleted ${deleted} pages.` });
    },
  });
  return (
    <Dialog
      title={`Delete "${title}"?`}
      onClose={onClose}
      footer={
        <>
          <Button data-autofocus onClick={onClose}>
            Keep {inside === 0 ? 'page' : 'pages'}
          </Button>
          <Button
            look="danger"
            busy={remove.isPending}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {remove.isPending ? 'Deleting…' : `Delete ${what}`}
          </Button>
        </>
      }
    >
      {inside > 0 && (
        <p>
          <strong>
            This also deletes the {inside} {inside === 1 ? 'page' : 'pages'} inside it.
          </strong>
        </p>
      )}
      <p>
        Attachments go too. The wiki has no restore button for deleted pages, but the text stays in
        the GitHub repository's history.
      </p>
      {remove.error !== null && (
        <Notice tone="danger">Couldn't delete it. {remove.error.message}</Notice>
      )}
    </Dialog>
  );
}
