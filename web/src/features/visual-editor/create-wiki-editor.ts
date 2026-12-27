import type { Ctx } from '@milkdown/kit/ctx';
import type { Node, TagParseRule } from '@milkdown/kit/prose/model';
import type { Plugin } from '@milkdown/kit/prose/state';
import type { NodeViewConstructor } from '@milkdown/kit/prose/view';
import {
  defaultValueCtx,
  Editor,
  editorViewOptionsCtx,
  nodeViewCtx,
  preserveSourceCtx,
  remarkStringifyOptionsCtx,
  rootCtx,
} from '@milkdown/kit/core';
import { clipboard } from '@milkdown/kit/plugin/clipboard';
import { cursor, dropIndicatorConfig } from '@milkdown/kit/plugin/cursor';
import { history } from '@milkdown/kit/plugin/history';
import { trailing } from '@milkdown/kit/plugin/trailing';
import {
  blockquoteSchema,
  commonmark,
  docSchema,
  headingKeymap,
  headingSchema,
  remarkHtmlTransformer,
  remarkLineBreak,
  remarkPreserveEmptyLinePlugin,
  wrapInHeadingInputRule,
} from '@milkdown/kit/preset/commonmark';
import {
  extendListItemSchemaForTask,
  gfm,
  remarkGFMPlugin,
  tableCellSchema,
  tableHeaderSchema,
  taskCheckboxPlugin,
} from '@milkdown/kit/preset/gfm';
import { textblockTypeInputRule } from '@milkdown/kit/prose/inputrules';
import { Fragment, Slice } from '@milkdown/kit/prose/model';
import { $inputRule, $prose } from '@milkdown/kit/utils';
import { alertSchema } from './alert-node.ts';
import { detailsSchema, detailsSummarySchema } from './details-node.ts';
import { htmlBlockSchema, htmlBreakSchema } from './html-nodes.ts';
import { imageBlockSchema, remarkImageBlock } from './image-block-node.ts';
import { remarkWiki } from './remark-wiki.ts';
import { withoutEmptyParagraphs } from './without-empty-paragraphs.ts';
import { required } from './required.ts';

type Options = {
  root: HTMLElement;
  source: string;
  attributes?: Record<string, string>;
  nodeViews?: Record<string, NodeViewConstructor>;
  /** Run before the plugins of the editor itself, so they see keys first. */
  plugins?: ((ctx: Ctx) => Plugin)[];
};

/** The editor with the wiki's schema and Markdown rules. The corpus check uses it with no interface. */
export function createWikiEditor(options: Options): Editor {
  const { root, source, attributes = {}, nodeViews = {}, plugins = [] } = options;
  const replaced = new Set(
    [
      remarkPreserveEmptyLinePlugin,
      remarkHtmlTransformer,
      remarkLineBreak,
      wrapInHeadingInputRule,
    ].flat(),
  );
  return Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, source);
      ctx.set(preserveSourceCtx, true);
      ctx.set(editorViewOptionsCtx, {
        attributes,
        transformPasted,
        transformPastedHTML,
        scrollThreshold: BARS,
        scrollMargin: BARS,
      });
      ctx.set(nodeViewCtx, Object.entries(nodeViews));
      ctx.set(dropIndicatorConfig.key, { class: 'drop-indicator', width: 3, color: false });
      configureMarkdown(ctx);
      configureSchema(ctx);
    })
    .use(plugins.map((plugin) => $prose(plugin)))
    .use(commonmark.filter((plugin) => !replaced.has(plugin)))
    .use([remarkWiki, remarkLineBreak].flat())
    .use(headingInputRule)
    .use(gfm)
    .use(taskCheckboxPlugin)
    .use([remarkImageBlock, imageBlockSchema].flat())
    .use([alertSchema, detailsSchema, detailsSummarySchema].flat())
    .use([htmlBlockSchema, htmlBreakSchema].flat())
    .use([history, trailing, clipboard, cursor].flat());
}

/** Room for the bars that stay above and below the text, so that they never hide the cursor. */
const BARS = { top: 116, right: 0, bottom: 80, left: 0 };

/** The page title is the only first-level heading, so `# ` starts a second-level one. */
const headingInputRule = $inputRule((ctx) =>
  textblockTypeInputRule(/^(#{1,6})\s$/, headingSchema.type(ctx), (match) => ({
    level: Math.max(2, required(match[1]).length),
  })),
);

function transformPasted(slice: Slice): Slice {
  const lower = (content: Fragment): Fragment => {
    const nodes: Node[] = [];
    content.forEach((node) => {
      const isTitle = node.type.name === 'heading' && node.attrs.level === 1;
      nodes.push(
        isTitle
          ? node.type.create({ ...node.attrs, level: 2 }, node.content)
          : node.copy(lower(node.content)),
      );
    });
    return Fragment.from(nodes);
  };
  return new Slice(lower(slice.content), slice.openStart, slice.openEnd);
}

/** A pasted `data:` or `file:` image would put its bytes, or a dead path, into the Markdown. */
function transformPastedHTML(html: string): string {
  return html.replace(/<img\b[^>]*?\ssrc\s*=\s*["']?(?:data|file|blob|cid):[^>]*>/gi, '');
}

function configureMarkdown(ctx: Ctx): void {
  ctx.set(remarkStringifyOptionsCtx, {
    ...ctx.get(remarkStringifyOptionsCtx),
    bullet: '-',
    emphasis: '_',
    strong: '*',
    fence: '`',
    fences: true,
    rule: '-',
    listItemIndent: 'one',
    incrementListMarker: true,
  });
  ctx.set(remarkGFMPlugin.options.key, { tablePipeAlign: false });
}

function configureSchema(ctx: Ctx): void {
  ctx.update(headingKeymap.key, (keys) => ({
    ...keys,
    TurnIntoH1: { ...keys.TurnIntoH1, shortcuts: [] },
  }));
  ctx.update(docSchema.key, (schema) => (schemaCtx) => ({
    ...schema(schemaCtx),
    toMarkdown: {
      match: (node) => node.type.name === 'doc',
      runner: (state, node) => {
        state.injectRoot('root', withoutEmptyParagraphs(node.content));
      },
    },
  }));
  for (const { key } of [blockquoteSchema, extendListItemSchemaForTask]) {
    ctx.update(key, (schema) => (schemaCtx) => {
      const original = schema(schemaCtx);
      const { match, runner } = original.toMarkdown;
      return {
        ...original,
        toMarkdown: {
          match,
          runner: (state, node) => runner(state, node.copy(withoutEmptyParagraphs(node.content))),
        },
      };
    });
  }
  ctx.update(extendListItemSchemaForTask.key, (schema) => (schemaCtx) => {
    const original = schema(schemaCtx);
    return { ...original, attrs: { ...original.attrs, spread: { default: false } } };
  });
  for (const { key } of [tableCellSchema, tableHeaderSchema]) {
    ctx.update(key, (schema) => (schemaCtx) => {
      const original = schema(schemaCtx);
      return {
        ...original,
        attrs: { ...original.attrs, alignment: { default: null } },
        parseDOM: (original.parseDOM as TagParseRule[]).map((rule) => ({
          ...rule,
          getAttrs: (dom) => ({
            ...rule.getAttrs?.(dom),
            alignment: dom.style.textAlign || null,
          }),
        })),
      };
    });
  }
}
