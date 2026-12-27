import type { Ctx } from '@milkdown/kit/ctx';

import {
  documentSerializerCtx,
  editorViewCtx,
  markdownSourceKey,
  parserCtx,
  serializerCtx,
} from '@milkdown/kit/core';

import { restoreUntouchedLines } from './restore-untouched-lines.ts';

/** Writes the document as Markdown, keeping the original text of what was not edited. */
export function writeMarkdown(ctx: Ctx, source: string): string {
  const { state } = ctx.get(editorViewCtx);
  const output = ctx.get(documentSerializerCtx)(state.doc, markdownSourceKey.getState(state));
  const normalise = (markdown: string) => ctx.get(serializerCtx)(ctx.get(parserCtx)(markdown));
  return restoreUntouchedLines(source, output, normalise);
}
