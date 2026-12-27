import type { InferContractRouterOutputs } from '@orpc/contract';
import { draftContract } from './draft-contract.ts';
import { pageContract } from './page-contract.ts';
import {
  fileContract,
  healthContract,
  historyContract,
  meContract,
  searchContract,
  treeContract,
} from './wiki-contract.ts';

export const contract = {
  me: meContract,
  tree: treeContract,
  page: pageContract,
  draft: draftContract,
  file: fileContract,
  history: historyContract,
  search: searchContract,
  health: healthContract,
};

type ApiOutputs = InferContractRouterOutputs<typeof contract>;

export type Page = ApiOutputs['page']['get'];
export type Draft = NonNullable<Page['draft']>;
export type TreePage = ApiOutputs['tree']['get']['pages'][number];
export type Version = ApiOutputs['history']['list']['versions'][number];
export type SearchPage = ApiOutputs['search']['index']['pages'][number];
