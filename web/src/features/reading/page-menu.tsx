import { useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Download, Ellipsis, ExternalLink, History } from 'lucide-react';
import { IconButton } from '#ui/button.tsx';
import { Menu, MenuItem } from '#ui/menu.tsx';
import { orpc } from '../../lib/api.ts';
import type { ReadablePage } from '../../lib/queries.ts';
import { PageMenuItems } from '../organising/page-menu-items.tsx';

export function PageMenu({ page }: { page: ReadablePage }) {
  const { path } = page;
  const navigate = useNavigate();
  const repoUrl = useQuery(orpc.me.get.queryOptions({ staleTime: Number.POSITIVE_INFINITY })).data
    ?.repoUrl;
  return (
    <Menu
      label="Page actions"
      trigger={(trigger) => (
        <IconButton {...trigger} label="Page actions">
          <Ellipsis size={18} aria-hidden />
        </IconButton>
      )}
    >
      <MenuItem
        icon={<History size={16} />}
        onSelect={() =>
          void navigate({
            to: '/$',
            params: { _splat: path },
            search: { history: true },
            resetScroll: false,
          })
        }
      >
        History
      </MenuItem>
      <MenuItem icon={<Download size={16} />} onSelect={() => download(page)}>
        Download .md
      </MenuItem>
      {repoUrl && (
        <MenuItem
          icon={<ExternalLink size={16} />}
          onSelect={() => {
            const folder = path === '' ? '' : `${path}/`;
            window.open(`${repoUrl}/blob/main/${folder}README.md`, '_blank', 'noopener');
          }}
        >
          View on GitHub
        </MenuItem>
      )}
      <PageMenuItems path={path} />
    </Menu>
  );
}

function download({ path, markdown }: ReadablePage): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
  link.download = `${path.split('/').at(-1) || 'home'}.md`;
  link.click();
  URL.revokeObjectURL(link.href);
}
