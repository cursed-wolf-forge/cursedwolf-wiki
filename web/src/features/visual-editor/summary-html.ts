import { required } from './required.ts';
export type SummaryMark = 'strong' | 'emphasis' | 'inlineCode';
export type SummaryRun = { text: string; marks: SummaryMark[] };

/**
 * Reads the inner HTML of a `<summary>` as text with simple marks. Returns
 * `null` for HTML that has no exact form in the editor.
 */
export function parseSummaryHtml(html: string): SummaryRun[] | null {
  const runs: SummaryRun[] = [];
  const open: SummaryMark[] = [];

  for (const [token] of html.matchAll(/<[^>]*>|[^<]+|</g)) {
    if (!token.startsWith('<')) {
      const text = decodeEntities(token);
      if (text === null) return null;
      runs.push({ text, marks: [...open] });
      continue;
    }
    const tag = /^<(\/?)(strong|b|em|i|code)>$/i.exec(token);
    if (!tag) return null;
    const mark = required(MARK_OF_TAG[required(tag[2]).toLowerCase()]);
    if (!tag[1]) {
      if (open.includes(mark)) return null;
      open.push(mark);
    } else if (open.pop() !== mark) {
      return null;
    }
  }
  return open.length === 0 ? runs : null;
}

/** Writes runs as the inner HTML of a `<summary>`. */
export function toSummaryHtml(runs: SummaryRun[]): string {
  let html = '';
  let open: SummaryMark[] = [];
  for (const run of [...runs, { text: '', marks: [] }]) {
    const wanted = MARK_ORDER.filter((mark) => run.marks.includes(mark));
    let shared = 0;
    while (shared < open.length && open[shared] === wanted[shared]) shared++;
    html += open
      .slice(shared)
      .toReversed()
      .map((mark) => `</${TAG_OF_MARK[mark]}>`)
      .join('');
    html += wanted
      .slice(shared)
      .map((mark) => `<${TAG_OF_MARK[mark]}>`)
      .join('');
    html += encodeEntities(run.text);
    open = wanted;
  }
  return html;
}

const MARK_OF_TAG: Record<string, SummaryMark> = {
  strong: 'strong',
  b: 'strong',
  em: 'emphasis',
  i: 'emphasis',
  code: 'inlineCode',
};
const TAG_OF_MARK: Record<SummaryMark, string> = {
  strong: 'strong',
  emphasis: 'em',
  inlineCode: 'code',
};
const MARK_ORDER: SummaryMark[] = ['strong', 'emphasis', 'inlineCode'];
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};
const ENTITY = /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi;

function decodeEntities(text: string): string | null {
  let known = true;
  const decoded = text.replace(ENTITY, (whole, name: string) => {
    if (name.startsWith('#')) {
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      if (code > 0 && code <= 0x10ffff) return String.fromCodePoint(code);
    }
    const value = ENTITIES[name];
    if (value === undefined) known = false;
    return value ?? whole;
  });
  return known ? decoded : null;
}

function encodeEntities(text: string): string {
  return text
    .replace(ENTITY, '&amp;$1;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\u00a0', '&nbsp;');
}
