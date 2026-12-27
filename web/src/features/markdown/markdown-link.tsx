import { Link } from '@tanstack/react-router';
import { type ComponentProps, use } from 'react';
import { resolveLink } from '../../lib/page-links.ts';
import { scrollToSection } from '../../lib/scroll-to-section.ts';
import { MarkdownContext } from './markdown-context.ts';

export function MarkdownLink({ href, children, ...props }: ComponentProps<'a'>) {
  const { location, linksInNewTab } = use(MarkdownContext);
  if (href === undefined) return <a {...props}>{children}</a>;

  const target = resolveLink(location, href);
  if (target.kind === 'section') {
    return (
      <a
        {...props}
        href={`#${target.hash}`}
        onClick={(event) => {
          if (scrollToSection(target.hash)) event.preventDefault();
          if (!linksInNewTab) history.replaceState(history.state, '', `#${target.hash}`);
        }}
      >
        {children}
      </a>
    );
  }
  if (target.kind === 'page') {
    return (
      <Link
        {...props}
        to="/$"
        params={{ _splat: target.path }}
        hash={target.hash}
        target={linksInNewTab ? '_blank' : undefined}
      >
        {children}
      </Link>
    );
  }
  return (
    <a {...props} href={target.url} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
