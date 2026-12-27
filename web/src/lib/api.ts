import { ORPCError } from '@orpc/client';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import { createApiClient } from './create-api-client.ts';

export const api = createApiClient(new URL('/api', window.location.origin).href);

export const orpc = createTanstackQueryUtils(api);

/** The server was never reached, or something in front of it answered instead. */
export function isUnreachable(error: unknown): boolean {
  if (error instanceof ORPCError) return !error.defined && error.status >= 502;
  return (
    error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')
  );
}
