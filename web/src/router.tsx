import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { AppShell } from './features/shell/app-shell.tsx';
import { pageOptions } from './lib/queries.ts';
import { queryClient } from './lib/query-client.ts';
import { parseSearch, stringifySearch } from './lib/search-params.ts';
import { ErrorScreen } from './routes/error-screen.tsx';
import { PageRoute } from './routes/page-route.tsx';

const flag = z.optional(z.catch(z.literal(true), true));
const text = z.optional(z.catch(z.string(), ''));

const searchSchema = z.object({
  edit: flag,
  history: flag,
  version: text,
  draft: text,
  parent: text,
  title: text,
});

const rootRoute = createRootRoute({ component: AppShell, errorComponent: ErrorScreen });

const pageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/$',
  validateSearch: searchSchema,
  beforeLoad: ({ params: { _splat: path }, search }) => {
    if (path !== '_new' || search.draft) return;
    // A bookmarked or typed address starts a page of its own.
    throw redirect({
      to: '/$',
      params: { _splat: path },
      search: { ...search, draft: crypto.randomUUID(), parent: search.parent ?? '' },
      replace: true,
    });
  },
  loader: ({ params: { _splat: path = '' } }) => {
    if (!path.startsWith('_')) void queryClient.prefetchQuery(pageOptions(path));
  },
  component: PageRoute,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([pageRoute]),
  parseSearch,
  stringifySearch,
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  trailingSlash: 'never',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
