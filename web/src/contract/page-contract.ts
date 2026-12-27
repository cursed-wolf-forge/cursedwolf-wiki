import { oc } from '@orpc/contract';
import * as z from 'zod/mini';
import { draftSchema } from './draft-contract.ts';
import { notFound, notUtf8, requestErrors, writeErrors } from './errors.ts';

const pageSchema = z.object({
  path: z.string(),
  title: z.string(),
  markdown: z.string(),
  blob: z.string(),
  updatedAt: z.string(),
  updatedBy: z.string(),
  draft: z.nullable(draftSchema),
});

const pageQuery = z.object({ path: z.string() });

const conflictSchema = z.object({
  current: z.object({
    markdown: z.string(),
    blob: z.string(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
  base: z.string(),
});

export const pageContract = {
  get: oc
    .route({ method: 'GET', path: '/page' })
    .input(pageQuery)
    .output(pageSchema)
    .errors({ ...requestErrors, ...notFound, ...notUtf8 }),
  save: oc
    .route({ method: 'PUT', path: '/page', inputStructure: 'detailed' })
    .input(
      z.object({
        query: pageQuery,
        body: z.object({
          markdown: z.string(),
          baseBlob: z.string(),
          message: z.optional(z.string()),
        }),
      }),
    )
    .output(z.object({ page: pageSchema, merged: z.boolean() }))
    .errors({
      ...requestErrors,
      ...writeErrors,
      ...notFound,
      ...notUtf8,
      CONFLICT: { status: 409, data: conflictSchema },
    }),
  create: oc
    .route({ method: 'POST', path: '/page' })
    .input(
      z.object({
        parent: z.string(),
        title: z.string(),
        markdown: z.string(),
        draftId: z.optional(z.string()),
      }),
    )
    .output(pageSchema)
    .errors({ ...requestErrors, ...writeErrors, ...notFound }),
  move: oc
    .route({ method: 'POST', path: '/page/move', inputStructure: 'detailed' })
    .input(
      z.object({
        query: pageQuery,
        body: z.object({
          parent: z.string(),
          title: z.optional(z.string()),
          order: z.optional(z.int()),
        }),
      }),
    )
    .output(z.object({ page: pageSchema, linksUpdated: z.int() }))
    .errors({ ...requestErrors, ...writeErrors, ...notFound, ...notUtf8 }),
  remove: oc
    .route({ method: 'DELETE', path: '/page', inputStructure: 'detailed' })
    .input(z.object({ query: pageQuery }))
    .output(z.object({ deleted: z.int() }))
    .errors({ ...requestErrors, ...writeErrors, ...notFound }),
};
