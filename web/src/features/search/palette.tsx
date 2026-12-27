import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  CirclePlus,
  FileText,
  FolderInput,
  History,
  Moon,
  PanelLeft,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { IconButton } from '#ui/button.tsx';
import { useModal } from '#ui/dialog.tsx';
import { toParentPath } from '../../lib/page-links.ts';
import { useSearchIndex, useTree } from '../../lib/queries.ts';
import { useNewPage } from '../editing/use-new-page.ts';
import { listAncestors } from '../page-tree/build-tree.ts';
import { useShell } from '../shell/shell-context.ts';
import { useTheme } from '../theme/use-theme.ts';
import { buildSearch } from './build-search.ts';
import { Highlighted } from './highlighted.tsx';
import styles from './palette.module.css';
import { loadRecentPages } from './recent-pages.ts';

type Item = {
  id: string;
  icon: ReactNode;
  label: ReactNode;
  detail?: string | undefined;
  snippet?: ReactNode;
  run: () => void;
};

type PaletteProps = { initialQuery: string; onClose: () => void };

export function Palette({ initialQuery, onClose }: PaletteProps) {
  const dialog = useModal();
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const { groups, loading } = useItems(query.trim());
  const items = groups.flatMap((group) => group.items);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (item: Item | undefined) => {
    if (item === undefined) return;
    dialog.current?.close();
    item.run();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step !== undefined && items.length > 0) {
      event.preventDefault();
      setActive((active + step + items.length) % items.length);
    }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      choose(items[active]);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Search and commands"
      className={styles.palette}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={styles.frame}>
        <div className={styles.search}>
          <Search size={18} aria-hidden />
          <input
            data-autofocus
            type="text"
            role="combobox"
            aria-label="Search pages and commands"
            aria-expanded
            aria-controls="palette-results"
            aria-autocomplete="list"
            aria-activedescendant={items.length === 0 ? undefined : `palette-${active}`}
            placeholder="Search pages and commands"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <IconButton
            label={query === '' ? 'Close search' : 'Clear search'}
            onClick={() => {
              if (query === '') dialog.current?.close();
              setQuery('');
              setActive(0);
              dialog.current?.querySelector('input')?.focus();
            }}
          >
            <X size={18} aria-hidden />
          </IconButton>
        </div>
        <div
          ref={list}
          id="palette-results"
          role="listbox"
          aria-label="Results"
          className={styles.results}
        >
          {groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <p className={styles.group}>{group.label}</p>
              {group.items.map((item) => {
                const index = items.indexOf(item);
                return (
                  <div
                    key={item.id}
                    id={`palette-${index}`}
                    role="option"
                    aria-selected={index === active}
                    className={styles.item}
                    onPointerMove={() => setActive(index)}
                    onClick={() => choose(item)}
                  >
                    <span className={styles.icon}>{item.icon}</span>
                    <span className={styles.text}>
                      <span className={styles.label}>
                        <span className={styles.title}>{item.label}</span>
                        {item.detail !== undefined && <small>{item.detail}</small>}
                      </span>
                      {item.snippet !== undefined && (
                        <span className={styles.snippet}>{item.snippet}</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <p role="status" className={styles.status}>
          {loading ? 'Loading pages…' : toStatus(groups, query.trim())}
        </p>
      </div>
    </dialog>
  );
}

type Group = { label: string; items: Item[] };

function useItems(query: string): { groups: Group[]; loading: boolean } {
  const pages = useTree().data?.pages;
  const indexed = useSearchIndex().data?.pages;
  const search = useMemo(() => (indexed === undefined ? null : buildSearch(indexed)), [indexed]);
  const results = useMemo(() => search?.(query) ?? [], [search, query]);
  const [recent] = useState(loadRecentPages);
  const commands = useCommands();
  const navigate = useNavigate();
  const newPage = useNewPage();
  const { pathname } = useLocation();

  if (pages === undefined) return { groups: [], loading: true };
  const titles = new Map(pages.map((page) => [page.path, page.title]));
  const toPageItem = (path: string): Item => ({
    id: `page:${path}`,
    icon: <FileText size={16} aria-hidden />,
    label: titles.get(path) ?? path,
    detail: listAncestors(path)
      .map((ancestor) => titles.get(ancestor) ?? ancestor)
      .join(' / '),
    run: () => void navigate({ to: '/$', params: { _splat: path } }),
  });

  if (query === '') {
    const current = pathname.slice(1);
    const known = recent.filter((path) => titles.has(path) && path !== current).slice(0, 8);
    return {
      groups: [
        ...(known.length > 0 ? [{ label: 'Recent pages', items: known.map(toPageItem) }] : []),
        { label: 'Commands', items: commands },
      ],
      loading: false,
    };
  }

  const matching = commands.filter((command) =>
    String(command.label).toLowerCase().includes(query.toLowerCase()),
  );
  const create: Item = {
    id: 'create',
    icon: <CirclePlus size={16} aria-hidden />,
    label: `Create page "${query}"`,
    run: () => newPage('', query),
  };
  return {
    groups: [
      ...(results.length > 0
        ? [
            {
              label: 'Pages',
              items: results.map((result) => ({
                ...toPageItem(result.path),
                label: <Highlighted text={result.title} query={query} />,
                snippet: <Highlighted text={result.snippet} query={query} />,
              })),
            },
          ]
        : []),
      ...(matching.length > 0 ? [{ label: 'Commands', items: matching }] : []),
      ...(results.length === 0 ? [{ label: 'New', items: [create] }] : []),
    ],
    loading: search === null,
  };
}

function useCommands(): Item[] {
  const { openDialog, toggleSidebar } = useShell();
  const [theme, setTheme] = useTheme();
  const navigate = useNavigate();
  const newPage = useNewPage();
  const { pathname } = useLocation();
  const path = pathname.slice(1);
  const onPage = !path.startsWith('_');
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const toPage = (search: { edit?: true; history?: true }) =>
    void navigate({ to: '/$', params: { _splat: path }, search });

  return [
    {
      id: 'new',
      icon: <CirclePlus size={16} aria-hidden />,
      label: 'New page',
      run: () => newPage(onPage ? toParentPath(path) : ''),
    },
    ...(onPage
      ? [
          {
            id: 'edit',
            icon: <Pencil size={16} aria-hidden />,
            label: 'Edit this page',
            run: () => toPage({ edit: true }),
          },
          {
            id: 'history',
            icon: <History size={16} aria-hidden />,
            label: 'Show history of this page',
            run: () => toPage({ history: true }),
          },
        ]
      : []),
    ...(onPage && path !== ''
      ? [
          {
            id: 'move',
            icon: <FolderInput size={16} aria-hidden />,
            label: 'Move this page',
            run: () => openDialog({ kind: 'move', path }),
          },
        ]
      : []),
    {
      id: 'theme',
      icon: <Moon size={16} aria-hidden />,
      label: dark ? 'Use light theme' : 'Use dark theme',
      run: () => setTheme(dark ? 'light' : 'dark'),
    },
    {
      id: 'sidebar',
      icon: <PanelLeft size={16} aria-hidden />,
      label: 'Show or hide the sidebar',
      run: toggleSidebar,
    },
  ];
}

function toStatus(groups: Group[], query: string): string {
  const pages = groups.find((group) => group.label === 'Pages')?.items.length ?? 0;
  if (query === '') return 'Type to search every page. ↑ ↓ to choose, Enter to open.';
  if (pages === 0) return `No pages match "${query}".`;
  return pages === 1 ? '1 page' : `${pages} pages`;
}
