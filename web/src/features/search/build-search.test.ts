import { expect, test } from 'vitest';
import { buildSearch } from './build-search.ts';

test('an exact title comes first, then a title that starts with the words, then the rest', () => {
  const search = buildSearch([
    { path: 'notes', title: 'Notes', markdown: 'boiler boiler boiler boiler' },
    { path: 'service', title: 'Old boiler', markdown: '' },
    { path: 'manual', title: 'Boiler manual', markdown: '' },
    { path: 'boiler', title: 'Boiler', markdown: 'Serviced yearly.' },
  ]);
  expect(search('boiler').map((result) => result.path)).toEqual([
    'boiler',
    'manual',
    'service',
    'notes',
  ]);
});

test('finds text in tables and HTML, but not markup or front matter', () => {
  const search = buildSearch([
    {
      path: 'a',
      title: 'A',
      markdown:
        '---\ntitle: A\nsecret: yes\n---\n\n| x |\n| - |\n| paprika |\n\n<table><tr><td>cumin</td></tr></table>',
    },
  ]);
  expect(search('paprika')).toHaveLength(1);
  expect(search('cumin')[0]?.snippet).toContain('cumin');
  expect(search('colspan')).toHaveLength(0);
  expect(search('secret')).toHaveLength(0);
});
