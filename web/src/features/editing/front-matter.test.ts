import { describe, expect, test } from 'vitest';
import { readTitle, setBody, setText, setTitle, splitFrontMatter } from './front-matter.ts';

describe('splitFrontMatter', () => {
  test.each([
    '---\ntitle: A\n---\n\nBody\n',
    '---\ntitle: A\n---',
    '---\n---\nBody',
    'No front matter\n\n---\n\nrule',
    '',
    '---\nnot closed\n',
  ])('gives back every byte of %j', (markdown) => {
    const { frontMatter, body } = splitFrontMatter(markdown);
    expect(frontMatter + body).toBe(markdown);
  });

  test('does not take a rule in the body for front matter', () => {
    expect(splitFrontMatter('Text\n\n---\n\nMore\n\n---\n').frontMatter).toBe('');
  });
});

describe('setText', () => {
  test('takes the title and body, and keeps the order', () => {
    const now = '---\ntitle: New\norder: 4\n---\n\nNew text\n';
    const old = '---\ntitle: Old\norder: 1\n---\n\nOld text\n';
    expect(setText(now, old)).toBe('---\ntitle: Old\norder: 4\n---\n\nOld text\n');
  });

  test('gives the text as it is when either title cannot be read', () => {
    const broken = '---\ntitle: "open\n---\n\nText\n';
    expect(setText('---\ntitle: A\n---\n\nB\n', broken)).toBe(broken);
  });
});

test('setBody leaves a gap after front matter that ends the file', () => {
  expect(setBody('---\ntitle: A\n---', 'Text\n')).toBe('---\ntitle: A\n---\n\nText\n');
});

describe('setTitle', () => {
  test('keeps comments, quoting, order and unknown keys', () => {
    const markdown =
      '---\n# mine\norder:   3\ntitle: "Old"   # why\ntags: [a,  b]\n---\n\n## Hi\n\ntitle: Old\n';
    expect(setTitle(markdown, 'New')).toBe(markdown.replace('"Old"', 'New'));
  });

  test.each([
    'Tim: the "wolf"',
    '#1 page',
    "it's",
    'true',
    '2026',
    '- list',
    ' spaced ',
    'back\\slash',
    '',
    'x'.repeat(200),
  ])('round trips %j', (title) => {
    const changed = setTitle('---\ntitle: Old\norder: 1\n---\n\nBody\n', title);
    expect(readTitle(changed)).toBe(title);
    expect(changed.endsWith('\norder: 1\n---\n\nBody\n')).toBe(true);
  });

  test('adds a title where there is none', () => {
    expect(setTitle('Body\n', 'New')).toBe('---\ntitle: New\n---\n\nBody\n');
    expect(setTitle('---\norder: 1\n---\nBody', 'New')).toBe(
      '---\ntitle: New\norder: 1\n---\nBody',
    );
    expect(readTitle(setTitle('---\ntitle:\norder: 1\n---\n', 'New'))).toBe('New');
  });
});

test('readTitle reports front matter it cannot read', () => {
  expect(readTitle('---\ntitle: "open\n---\n')).toBeNull();
  expect(readTitle('Body')).toBe('');
});
