import { createORPCClient } from '@orpc/client';
import type { ContractRouterClient } from '@orpc/contract';
import { ResponseValidationPlugin } from '@orpc/contract/plugins';
import type { JsonifiedClient } from '@orpc/openapi-client';
import { OpenAPILink } from '@orpc/openapi-client/fetch';
import { contract } from '../contract/contract.ts';

export type ApiClient = JsonifiedClient<ContractRouterClient<typeof contract>>;

export function createApiClient(url: string): ApiClient {
  return createORPCClient(
    new OpenAPILink(contract, {
      url,
      headers: { 'X-Wiki': '1' },
      plugins: [new ResponseValidationPlugin(contract)],
    }),
  );
}
