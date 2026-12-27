import { isScalar, parseDocument, stringify } from 'yaml';

/** Splits a file so that `frontMatter + body` is always the original text. */
export function splitFrontMatter(markdown: string): { frontMatter: string; body: string } {
  const match = /^---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n+|$)/.exec(markdown);
  const frontMatter = match?.[0] ?? '';
  return { frontMatter, body: markdown.slice(frontMatter.length) };
}

/** The title, `''` when there is none, or null when the front matter cannot be read. */
export function readTitle(markdown: string): string | null {
  const document = parseFrontMatter(markdown);
  if (document.errors.length > 0) return null;
  const title = document.get('title');
  return title === undefined || title === null ? '' : String(title);
}

/** Replaces only the title's own characters, so every other byte stays as it was. */
export function setTitle(markdown: string, title: string): string {
  const { frontMatter, body } = splitFrontMatter(markdown);
  const value = stringify(title, { lineWidth: 0, blockQuote: false }).trimEnd();
  if (frontMatter === '') return `---\ntitle: ${value}\n---\n\n${body}`;

  const start = frontMatter.indexOf('\n') + 1;
  const node = parseFrontMatter(markdown).get('title', true);
  if (isScalar(node) && node.range) {
    const [from, to] = node.range;
    const space = frontMatter[start + from - 1] === ':' ? ' ' : '';
    return (
      frontMatter.slice(0, start + from) + space + value + frontMatter.slice(start + to) + body
    );
  }
  return `${frontMatter.slice(0, start)}title: ${value}\n${frontMatter.slice(start)}${body}`;
}

/** Puts another body under this file's front matter. */
export function setBody(markdown: string, body: string): string {
  const { frontMatter } = splitFrontMatter(markdown);
  const isOpen = frontMatter !== '' && !frontMatter.endsWith('\n') && body !== '';
  return frontMatter + (isOpen ? '\n\n' : '') + body;
}

/** Takes the title and body of another text, and keeps the rest of this file's front matter. */
export function setText(markdown: string, text: string): string {
  const title = readTitle(text);
  const own = readTitle(markdown);
  if (title === null || own === null) return text;
  const next = setBody(markdown, splitFrontMatter(text).body);
  return title === own ? next : setTitle(next, title);
}

function parseFrontMatter(markdown: string) {
  const { frontMatter } = splitFrontMatter(markdown);
  const start = frontMatter.indexOf('\n') + 1;
  return parseDocument(frontMatter.slice(start, frontMatter.lastIndexOf('\n---') + 1));
}
