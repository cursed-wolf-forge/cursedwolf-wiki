import type { Html, Literal, Paragraph, Parent, Root, RootContent } from 'mdast';

import { ALERT_KINDS, type AlertKind } from '../markdown/alerts.ts';
import { parseSummaryHtml } from './summary-html.ts';
import { required } from './required.ts';

type Position = Parent['position'];

export interface Alert extends Parent {
  type: 'wikiAlert';
  kind: AlertKind;
  /** Whether a blank quoted line separates the marker from the text. */
  gap: boolean;
}

export interface Details extends Parent {
  type: 'wikiDetails';
  /** The HTML up to the summary's text, such as `<details>\n<summary>`. */
  before: string;
  /** The summary's inner HTML. */
  summary: string;
  /** The HTML between the summary's text and the first block. */
  after: string;
}

export interface HtmlBlock extends Literal {
  type: 'wikiHtml';
}

export interface HtmlBreak extends Literal {
  type: 'wikiBreak';
}

declare module 'mdast' {
  interface RootContentMap {
    wikiAlert: Alert;
    wikiDetails: Details;
    wikiHtml: HtmlBlock;
    wikiBreak: HtmlBreak;
  }
}

/**
 * Turns the syntax this wiki uses beyond GitHub Flavored Markdown into nodes of
 * its own: alerts, `<details>` sections, other block HTML and `<br>`. Every
 * node keeps its place in `source`, so its text can be found again.
 */
export function groupWikiBlocks(tree: Root, source: string): void {
  groupChildren(tree, source, true);
}

const BLOCK_PARENTS = new Set([
  'root',
  'blockquote',
  'listItem',
  'footnoteDefinition',
  'wikiAlert',
  'wikiDetails',
]);

function groupChildren(parent: Parent, source: string, topLevel: boolean): void {
  if (BLOCK_PARENTS.has(parent.type))
    parent.children = groupHtml(parent.children, source, topLevel);

  parent.children = parent.children.map((child) => {
    if (child.type === 'html' && BREAK.test(child.value)) return { ...child, type: 'wikiBreak' };
    return child.type === 'blockquote' ? (toAlert(child.children, child.position) ?? child) : child;
  });

  for (const child of parent.children) {
    if (child.type === 'wikiDetails') groupChildren(child as Parent, source, topLevel);
    else if ('children' in child) groupChildren(child as Parent, source, false);
  }
}

const BREAK = /^<br\s*\/?>$/i;
const ALERT_MARKER = /^\[!(\w+)\][ \t]*(?:\n|$)/;

function toAlert(children: RootContent[], position: Position): Alert | null {
  const [first, ...rest] = children;
  if (first?.type !== 'paragraph') return null;
  const [text, ...inline] = first.children;
  if (text?.type !== 'text') return null;
  const marker = ALERT_MARKER.exec(text.value);
  const kind = ALERT_KINDS.find((candidate) => candidate === marker?.[1]?.toLowerCase());
  if (!marker || !kind) return null;

  const ownLine = marker[0].endsWith('\n') || inline.length === 0 || inline[0]?.type === 'break';
  if (!ownLine) return null;

  const value = text.value.slice(marker[0].length);
  const remaining = inline[0]?.type === 'break' && value === '' ? inline.slice(1) : inline;
  const body: Paragraph['children'] = value === '' ? remaining : [{ ...text, value }, ...remaining];
  const blocks = body.length > 0 ? [{ ...first, children: body }, ...rest] : rest;

  const markerLine = first.position?.end.line;
  const nextLine = rest[0]?.position?.start.line;
  const gap =
    body.length === 0 && markerLine != null && nextLine != null && nextLine > markerLine + 1;

  return {
    type: 'wikiAlert',
    kind,
    gap,
    children: blocks,
    position,
  };
}

type Tag = { kind: 'open' | 'close' | 'other'; node: RootContent; opening?: Opening };
type Opening = Pick<Details, 'before' | 'summary' | 'after'>;

/** Folds each `<details>` … `</details>` and `<table>` … `</table>` run into one node. */
function groupHtml(children: RootContent[], source: string, topLevel: boolean): RootContent[] {
  const parts = children.flatMap((child) =>
    child.type === 'html' ? splitDetailsTags(child, topLevel) : [toPart(child)],
  );
  const grouped = foldDetails(parts, source, topLevel);
  const joined = topLevel ? joinTables(grouped, source) : grouped;
  return joined.map((node) =>
    node.type === 'html' ? { type: 'wikiHtml', value: node.value, position: node.position } : node,
  );
}

function toPart(node: RootContent): Tag {
  return { kind: 'other', node };
}

const OPENING =
  /^(\s*<details(?:\s[^>]*)?>\s*<summary(?:\s[^>]*)?>)((?:(?!<\/?summary|<\/?details)[\s\S])*)(<\/summary>)/i;
const CLOSING = /^\s*<\/details>/i;

/** HTML with no blank line in it is one node, so `</details><details>` has to be cut apart. */
function splitDetailsTags(node: Html, topLevel: boolean): Tag[] {
  const tags: Tag[] = [];
  let at = 0;
  while (at < node.value.length) {
    const rest = node.value.slice(at);
    if (rest.trim() === '') break;
    const opening = OPENING.exec(rest);
    const match = opening ?? CLOSING.exec(rest);
    if (!match) return [toPart(node)];

    const length = match[0].length;
    const start = at + (rest.length - rest.trimStart().length);
    const part = { ...node, value: node.value.slice(start, at + length) };
    if (topLevel) part.position = slicePosition(node, start, at + length);
    tags.push(
      opening
        ? {
            kind: 'open',
            node: part,
            opening: {
              before: required(opening[1]).trimStart(),
              summary: required(opening[2]),
              after: required(opening[3]),
            },
          }
        : { kind: 'close', node: part },
    );
    at += length;
  }
  return tags;
}

function slicePosition(node: Html, from: number, to: number): Position {
  if (!node.position) return undefined;
  const { start } = node.position;
  const pointAt = (index: number) => {
    const lines = node.value.slice(0, index).split('\n');
    return {
      line: start.line + lines.length - 1,
      column: lines.length > 1 ? required(lines.at(-1)).length + 1 : start.column + index,
      offset: required(start.offset) + index,
    };
  };
  return { start: pointAt(from), end: pointAt(to) };
}

function foldDetails(parts: Tag[], source: string, topLevel: boolean): RootContent[] {
  const out: RootContent[] = [];
  let at = 0;
  while (at < parts.length) {
    const part = required(parts[at]);
    const end = part.kind === 'open' ? closingIndex(parts, at) : -1;
    if (part.kind !== 'open' || end < 0) {
      out.push(part.node);
      at++;
      continue;
    }
    const position = spanOf(part.node, required(parts[end]).node);
    if (parseSummaryHtml(required(part.opening).summary)) {
      const children = foldDetails(parts.slice(at + 1, end), source, topLevel);
      out.push({ type: 'wikiDetails', ...required(part.opening), children, position });
    } else if (topLevel) {
      out.push({ type: 'wikiHtml', value: sliceOf(source, position), position });
    } else {
      out.push(...parts.slice(at, end + 1).map(({ node }) => node));
    }
    at = end + 1;
  }
  return out;
}

function closingIndex(parts: Tag[], from: number): number {
  let depth = 0;
  for (let at = from; at < parts.length; at++) {
    const { kind } = required(parts[at]);
    if (kind === 'open') depth++;
    if (kind === 'close' && --depth === 0) return at;
  }
  return -1;
}

/** An HTML table with blank lines inside parses as many nodes. Its source text is one block. */
function joinTables(children: RootContent[], source: string): RootContent[] {
  const out: RootContent[] = [];
  let at = 0;
  while (at < children.length) {
    const child = required(children[at]);
    const end = child.type === 'html' ? tableEnd(children, at) : at;
    if (end === at) {
      out.push(child);
    } else {
      const position = spanOf(child, required(children[end]));
      out.push({ type: 'wikiHtml', value: sliceOf(source, position), position });
    }
    at = end + 1;
  }
  return out;
}

function tableEnd(children: RootContent[], from: number): number {
  let depth = 0;
  for (let at = from; at < children.length; at++) {
    const child = required(children[at]);
    if (child.type !== 'html') continue;
    depth += count(child.value, /<table[\s>]/gi) - count(child.value, /<\/table>/gi);
    if (depth <= 0) return at;
  }
  return from;
}

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

function sliceOf(source: string, position: Position): string {
  const { start, end } = required(position);
  return source.slice(start.offset, end.offset);
}

function spanOf(first: RootContent, last: RootContent): Position {
  if (!first.position || !last.position) return undefined;
  return { start: first.position.start, end: last.position.end };
}
