import { FolderInput, Link2, PencilLine, Trash2 } from 'lucide-react';
import { MenuItem, MenuSeparator } from '#ui/menu.tsx';
import { copyLink } from '../../lib/copy-link.ts';
import { toPageUrl } from '../../lib/page-links.ts';
import { useShell } from '../shell/shell-context.ts';

/** The actions a page has in the tree and in its own menu. The home page cannot be moved. */
export function PageMenuItems({ path }: { path: string }) {
  const { openDialog } = useShell();
  return (
    <>
      <MenuItem icon={<Link2 size={16} />} onSelect={() => void copyLink(toPageUrl(path))}>
        Copy link
      </MenuItem>
      {path !== '' && (
        <>
          <MenuItem
            icon={<PencilLine size={16} />}
            onSelect={() => openDialog({ kind: 'rename', path })}
          >
            Rename…
          </MenuItem>
          <MenuItem
            icon={<FolderInput size={16} />}
            onSelect={() => openDialog({ kind: 'move', path })}
          >
            Move…
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            danger
            icon={<Trash2 size={16} />}
            onSelect={() => openDialog({ kind: 'delete', path })}
          >
            Delete…
          </MenuItem>
        </>
      )}
    </>
  );
}
