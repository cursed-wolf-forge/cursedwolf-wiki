const REPOSITORY = 'http://repository.invalid/';

export type LinkTarget =
  | { kind: 'page'; path: string; hash: string }
  | { kind: 'section'; hash: string }
  | { kind: 'file'; url: string }
  | { kind: 'external'; url: string };

/** Where a page's Markdown lives. A page that is not saved yet has a draft id for its files. */
export type PageLocation = { path: string; draftId?: string };

/** Reads a link the way GitHub would, from the page's own README.md. */
export function resolveLink(from: PageLocation, href: string): LinkTarget {
  if (href.startsWith('#')) return { kind: 'section', hash: href.slice(1) };
  const url = parseUrl(href, REPOSITORY + (from.path === '' ? '' : `${from.path}/`));
  if (url === null) return { kind: 'external', url: href };
  if (url.origin === window.location.origin) return toAppTarget(url);
  if (!url.href.startsWith(REPOSITORY)) return { kind: 'external', url: href };

  const path = url.pathname.slice(1);
  const hash = url.hash.slice(1);
  if (/(^|\/)readme\.md$/i.test(path)) {
    return { kind: 'page', path: path.replace(/\/?readme\.md$/i, ''), hash };
  }
  if (isPagePath(path)) return { kind: 'page', path: path.replace(/\/$/, ''), hash };
  return { kind: 'file', url: toFileUrl(from, path) };
}

export function resolveFileUrl(from: PageLocation, src: string): string {
  const target = resolveLink(from, src);
  return target.kind === 'file' || target.kind === 'external' ? target.url : src;
}

/** An address for opening a link in its own tab, or null when it leads nowhere a tab can go. */
export function toTabUrl(from: PageLocation, href: string): string | null {
  const target = resolveLink(from, href);
  switch (target.kind) {
    case 'page':
      return toPageUrl(target.path) + (target.hash === '' ? '' : `#${target.hash}`);
    case 'section':
      return `${toPageUrl(from.path)}#${target.hash}`;
    case 'file':
      return target.url;
    case 'external':
      return /^(https?:|mailto:)/i.test(target.url) ? target.url : null;
    default:
      return target satisfies never;
  }
}

/** The relative link from one page to another that works on GitHub too. */
export function toMarkdownLink(fromPath: string, toPath: string): string {
  const from = toSegments(fromPath);
  const to = toSegments(toPath);
  let shared = 0;
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) shared += 1;
  return [...from.slice(shared).map(() => '..'), ...to.slice(shared), 'README.md'].join('/');
}

export function toPageUrl(path: string): string {
  return `/${path}`;
}

export function toParentPath(path: string): string {
  return toSegments(path).slice(0, -1).join('/');
}

function toSegments(path: string): string[] {
  return path === '' ? [] : path.split('/');
}

function parseUrl(href: string, base: string): URL | null {
  return URL.canParse(href, base) ? new URL(href, base) : null;
}

function toAppTarget(url: URL): LinkTarget {
  const path = url.pathname.replace(/^\/|\/$/g, '');
  return isPagePath(path)
    ? { kind: 'page', path, hash: url.hash.slice(1) }
    : { kind: 'external', url: url.href };
}

function isPagePath(path: string): boolean {
  return /^([a-z0-9]+(-[a-z0-9]+)*(\/|$))*$/.test(path);
}

function toFileUrl(from: PageLocation, path: string): string {
  const own = `${from.path === '' ? '' : `${from.path}/`}_files/`;
  return from.draftId !== undefined && path.startsWith(own)
    ? `/files/_drafts/${from.draftId}/${path.slice(own.length)}`
    : `/files/${path}`;
}
