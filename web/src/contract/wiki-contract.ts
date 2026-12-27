import { oc } from '@orpc/contract';
import * as z from 'zod/mini';
import { notFound, notUtf8, requestErrors, writeErrors } from './errors.ts';

const treePageSchema = z.object({
  path: z.string(),
  title: z.string(),
  order: z.nullable(z.int()),
  empty: z.boolean(),
  updatedAt: z.string(),
  updatedBy: z.string(),
});

const versionSchema = z.object({
  sha: z.string(),
  at: z.string(),
  by: z.string(),
  message: z.string(),
});

export const meContract = {
  get: oc
    .route({ method: 'GET', path: '/me' })
    .output(
      z.object({
        name: z.string(),
        email: z.string(),
        person: z.string(),
        repoUrl: z.nullable(z.string()),
      }),
    )
    .errors(requestErrors),
};

export const treeContract = {
  get: oc
    .route({ method: 'GET', path: '/tree' })
    .output(z.object({ head: z.string(), pages: z.array(treePageSchema) }))
    .errors(requestErrors),
};

export const searchContract = {
  index: oc
    .route({ method: 'GET', path: '/search-index' })
    .output(
      z.object({
        head: z.string(),
        pages: z.array(z.object({ path: z.string(), title: z.string(), markdown: z.string() })),
      }),
    )
    .errors(requestErrors),
};

export const historyContract = {
  list: oc
    .route({ method: 'GET', path: '/history' })
    .input(z.object({ path: z.string() }))
    .output(z.object({ versions: z.array(versionSchema) }))
    .errors({ ...requestErrors, ...notFound }),
  version: oc
    .route({ method: 'GET', path: '/version' })
    .input(z.object({ path: z.string(), sha: z.string() }))
    .output(z.object({ markdown: z.string(), sha: z.string(), at: z.string(), by: z.string() }))
    .errors({ ...requestErrors, ...notFound, ...notUtf8 }),
};

export const fileContract = {
  upload: oc
    .route({ method: 'POST', path: '/file', inputStructure: 'detailed' })
    .input(
      z.object({
        query: z.union([
          z.object({ path: z.string(), name: z.string() }),
          z.object({ draftId: z.string(), name: z.string() }),
        ]),
        body: z.instanceof(Blob),
      }),
    )
    .output(z.object({ url: z.string(), markdownPath: z.string() }))
    .errors({
      ...requestErrors,
      ...writeErrors,
      ...notFound,
    }),
};

export const healthContract = {
  get: oc
    .route({ method: 'GET', path: '/health' })
    .output(
      z.object({
        ok: z.boolean(),
        head: z.string(),
        lastFetchAt: z.nullable(z.string()),
        lastFetchError: z.nullable(z.string()),
      }),
    )
    .errors(requestErrors),
};
