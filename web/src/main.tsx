import '#ui/tokens.css';
import '#ui/base.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { createRoot } from 'react-dom/client';
import { loadHtmlSupport } from './features/markdown/use-html-tree.ts';
import { queryClient } from './lib/query-client.ts';
import { router } from './router.tsx';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root');

createRoot(root).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);

setTimeout(() => {
  void loadHtmlSupport();
  // Ctrl+K then typing must not outrun the download.
  void import('./features/search/palette.tsx');
}, 1500);
