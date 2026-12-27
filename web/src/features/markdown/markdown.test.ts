import type { Element, Root } from 'hast';
import rehypeRaw from 'rehype-raw';
import { describe, expect, test } from 'vitest';
import { visit } from 'unist-util-visit';
import { hasHtml, parseMarkdown } from './parse-markdown.ts';
import { toggleTask } from './sources.ts';
import { readHeadings, toHtmlTree } from './to-html-tree.ts';

describe('sanitising', () => {
  test.each([
    '<script>alert(1)</script>',
    '<img src="x" onerror="alert(1)">',
    '<a href="javascript:alert(1)">x</a>',
    '[x](javascript:alert(1))',
    '![x](data:text/html,hi)',
    '<iframe src="https://example.com"></iframe>',
    '<p style="position:fixed">x</p>',
    '<div class="markdown-alert evil" onclick="alert(1)">x</div>',
    '<details ontoggle="alert(1)" open><summary>x</summary></details>',
  ])('makes %j harmless', (markdown) => {
    const text = JSON.stringify(render(markdown));
    expect(text).not.toMatch(/javascript:|data:text|onerror|onClick|onToggle|iframe|style|evil/i);
    expect(text).not.toMatch(/"tagName":"script"/);
  });

  test('ids in the page cannot take the place of the app own', () => {
    expect(list(render('<p id="root">x</p>'), 'p')[0]?.properties.id).toBe('user-content-root');
  });

  test('keeps what the docs use', () => {
    const tree = render(
      '<details><summary>More</summary>\n\nH<sub>2</sub>O\n\n</details>\n\n<table><tr><td colspan="2">a</td></tr></table>',
    );
    for (const tag of ['details', 'summary', 'sub', 'table'])
      expect(list(tree, tag)).toHaveLength(1);
    expect(list(tree, 'td')[0]?.properties.colSpan).toBe(2);
  });
});

test('front matter is hidden', () => {
  expect(JSON.stringify(render('---\ntitle: Secret\n---\n\nBody'))).not.toContain('Secret');
});

test('heading ids match the ones GitHub makes', () => {
  const headings = readHeadings(
    render("## What's new?\n\n### A & B\n\n## What's new?\n\n#### Deep"),
  );
  expect(headings).toEqual([
    { id: 'whats-new', text: "What's new?", level: 2 },
    { id: 'a--b', text: 'A & B', level: 3 },
    { id: 'whats-new-1', text: "What's new?", level: 2 },
  ]);
});

describe('alerts', () => {
  test.each(['> [!NOTE]\n> Text', '> [!note]\n>\n> Text', '> \\[!NOTE]\n> Text'])(
    '%j is a note without its marker',
    (markdown) => {
      const tree = render(markdown);
      expect(list(tree, 'div')[0]?.properties.className).toEqual([
        'markdown-alert',
        'markdown-alert-note',
      ]);
      expect(JSON.stringify(tree)).not.toContain('[!');
    },
  );

  test.each(['> [!NOTE] same line', '> [!OTHER]\n> Text', '> Text'])(
    '%j is a quote',
    (markdown) => {
      expect(list(render(markdown), 'blockquote')).toHaveLength(1);
    },
  );
});

describe('tasks', () => {
  test('each box knows its own character in the source', () => {
    const markdown = '---\ntitle: A\n---\n\n- [ ] one\n  - [x] two\n1. [ ] three\n';
    const boxes = list(render(markdown), 'input');
    expect(boxes.map((box) => box.properties.ariaLabel)).toEqual(['one', 'two', 'three']);
    const offsets = boxes.map((box) => Number(box.properties.dataTask));
    expect(offsets.map((offset) => markdown[offset])).toEqual([' ', 'x', ' ']);
    expect(toggleTask(markdown, offsets[1] ?? 0)).toBe(markdown.replace('[x]', '[ ]'));
  });

  test('a box that moved is left alone', () => {
    expect(toggleTask('no box here', 4)).toBeNull();
    expect(toggleTask('[link](x)', 1)).toBeNull();
  });
});

function render(markdown: string): Root {
  const root = parseMarkdown(markdown);
  return toHtmlTree(root, markdown, hasHtml(root) ? rehypeRaw : null);
}

function list(tree: Root, tagName: string): Element[] {
  const found: Element[] = [];
  visit(tree, 'element', (node) => {
    if (node.tagName === tagName) found.push(node);
  });
  return found;
}
