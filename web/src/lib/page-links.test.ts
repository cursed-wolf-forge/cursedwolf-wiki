import { describe, expect, test } from 'vitest';
import { resolveFileUrl, resolveLink, toMarkdownLink, toTabUrl } from './page-links.ts';

describe('resolveLink', () => {
  test.each([
    ['cooking/tacos', '../ramen/README.md', 'cooking/ramen', ''],
    ['cooking/tacos', '../ramen/README.md#broth', 'cooking/ramen', 'broth'],
    ['cooking', 'tacos/README.md', 'cooking/tacos', ''],
    ['cooking', 'tacos', 'cooking/tacos', ''],
    ['cooking', '../README.md', '', ''],
    ['', 'cooking/README.md', 'cooking', ''],
    ['cooking', '/planning/README.md', 'planning', ''],
    ['cooking', `${window.location.origin}/planning/trip#day-1`, 'planning/trip', 'day-1'],
  ])('from %j, %j is the page %j', (from, href, path, hash) => {
    expect(resolveLink({ path: from }, href)).toEqual({ kind: 'page', path, hash });
  });

  test.each(['https://example.com/a.md', '//example.com', 'mailto:a@example.com'])(
    '%j leaves the wiki',
    (href) => {
      expect(resolveLink({ path: 'a' }, href)).toEqual({ kind: 'external', url: href });
    },
  );

  test('attachments come from the repository path', () => {
    expect(resolveLink({ path: 'cooking/tacos' }, '_files/my%20plan.pdf')).toEqual({
      kind: 'file',
      url: '/files/cooking/tacos/_files/my%20plan.pdf',
    });
    expect(resolveFileUrl({ path: 'a/b' }, '../_files/x.png')).toBe('/files/a/_files/x.png');
    expect(resolveFileUrl({ path: 'a' }, 'https://example.com/x.png')).toBe(
      'https://example.com/x.png',
    );
  });

  test('a page that is not saved yet reads its files from the draft', () => {
    expect(resolveFileUrl({ path: 'a/new', draftId: 'd1' }, '_files/x.png')).toBe(
      '/files/_drafts/d1/x.png',
    );
    expect(resolveFileUrl({ path: 'a/new', draftId: 'd1' }, '../_files/x.png')).toBe(
      '/files/a/_files/x.png',
    );
  });

  test('a section link stays on the page', () => {
    expect(resolveLink({ path: 'a' }, '#top')).toEqual({ kind: 'section', hash: 'top' });
  });
});

test.each([
  ['cooking/tacos', 'cooking/ramen', '../ramen/README.md'],
  ['cooking', 'cooking/tacos', 'tacos/README.md'],
  ['cooking/tacos', '', '../../README.md'],
  ['', 'cooking', 'cooking/README.md'],
  ['a/b/c', 'a/d', '../../d/README.md'],
])('the link from %j to %j is %j, and leads back there', (from, to, link) => {
  expect(toMarkdownLink(from, to)).toBe(link);
  expect(resolveLink({ path: from }, link)).toEqual({ kind: 'page', path: to, hash: '' });
});

test.each([
  ['../herbs/README.md#mint', '/garden/herbs#mint'],
  ['#soil', '/garden/beds#soil'],
  ['_files/plan.pdf', '/files/garden/beds/_files/plan.pdf'],
  ['https://example.com/a', 'https://example.com/a'],
  ['javascript:alert(1)', null],
])('%s opens in a tab as %s', (href, url) => {
  expect(toTabUrl({ path: 'garden/beds' }, href)).toBe(url);
});
