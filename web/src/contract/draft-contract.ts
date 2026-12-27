import { oc } from '@orpc/contract';
import * as z from 'zod/mini';
import { notFound, requestErrors, writeErrors } from './errors.ts';

export const draftSchema = z.object({
  markdown: z.string(),
  baseBlob: z.nullable(z.string()),
  parent: z.nullable(z.string()),
  savedAt: z.string(),
  pushed: z.boolean(),
});

const draftSummarySchema = z.object({
  path: z.optional(z.string()),
  draftId: z.optional(z.string()),
  title: z.string(),
  savedAt: z.string(),
});

const draftTarget = z.union([z.object({ path: z.string() }), z.object({ draftId: z.string() })]);

export const draftContract = {
  list: oc
    .route({ method: 'GET', path: '/drafts' })
    .output(z.object({ drafts: z.array(draftSummarySchema) }))
    .errors(requestErrors),
  get: oc
    .route({ method: 'GET', path: '/draft' })
    .input(z.object({ draftId: z.string() }))
    .output(draftSchema)
    .errors({ ...requestErrors, ...notFound }),
  save: oc
    .route({ method: 'PUT', path: '/draft', inputStructure: 'detailed' })
    .input(
      z.object({
        query: draftTarget,
        body: z.object({
          markdown: z.string(),
          baseBlob: z.optional(z.string()),
          parent: z.optional(z.string()),
        }),
      }),
    )
    .output(z.object({ savedAt: z.string() }))
    .errors({ ...requestErrors, ...writeErrors, ...notFound }),
  discard: oc
    .route({ method: 'DELETE', path: '/draft', inputStructure: 'detailed', successStatus: 204 })
    .input(z.object({ query: draftTarget }))
    .output(z.undefined())
    .errors({ ...requestErrors, ...writeErrors }),
};
