import type { Element, Root as HtmlRoot } from 'hast';
import type rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import type { Root } from 'mdast';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { EXIT, visit } from 'unist-util-visit';
import { markAlerts } from './alerts.ts';
import { sanitizeSchema } from './sanitize-schema.ts';
import { markSources } from './sources.ts';

export type Heading = { id: string; text: string; level: 2 | 3 };

/** The sanitised tree. Raw HTML in the source is dropped unless `html` is given. */
export function toHtmlTree(root: Root, markdown: string, html: typeof rehypeRaw | null): HtmlRoot {
  const tree = structuredClone(root);
  markAlerts(tree);
  markSources(tree, markdown);
  const processor = unified()
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(html === null ? [] : [html])
    .use(rehypeSanitize, sanitizeSchema)
    .use(rehypeSlug)
    .use(() => labelTasks);
  return processor.runSync(tree);
}

export function readHeadings(tree: HtmlRoot): Heading[] {
  const headings: Heading[] = [];
  visit(tree, 'element', (node) => {
    if (node.tagName !== 'h2' && node.tagName !== 'h3') return;
    const text = toText(node).trim();
    const id = node.properties.id;
    if (text === '' || typeof id !== 'string') return;
    headings.push({ id, text, level: node.tagName === 'h2' ? 2 : 3 });
  });
  return headings;
}

function labelTasks(tree: HtmlRoot): void {
  visit(tree, 'element', (item) => {
    if (item.tagName !== 'li' || item.properties.dataTask === undefined) return;
    const offset = item.properties.dataTask;
    delete item.properties.dataTask;
    visit(item, 'element', (box) => {
      if (box.tagName !== 'input') return;
      box.properties.dataTask = offset;
      box.properties.ariaLabel = toFirstLine(item);
      return EXIT;
    });
  });
}

function toFirstLine(item: Element): string {
  const first = item.children.filter(
    (child) => !(child.type === 'element' && (child.tagName === 'ul' || child.tagName === 'ol')),
  );
  return first.map(toText).join('').trim() || 'Task';
}

function toText(node: HtmlRoot['children'][number]): string {
  if (node.type === 'text') return node.value;
  return node.type === 'element' ? node.children.map(toText).join('') : '';
}
