import { QueryClient } from '@tanstack/react-query';
import { isUnreachable } from './api.ts';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The wiki may run on this computer, where it is reachable without a network.
      networkMode: 'always',
      retry: (count, error) => isUnreachable(error) && count < 2,
    },
    mutations: { networkMode: 'always' },
  },
});
