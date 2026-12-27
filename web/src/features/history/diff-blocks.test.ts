import { expect, test } from 'vitest';
import { diffBlocks } from './diff-blocks.ts';

test('marks only the blocks that changed, and ignores front matter', () => {
  const before = '---\ntitle: A\n---\n\nOne\n\nTwo\n\nThree\n';
  const after = '---\ntitle: B\n---\n\nOne\n\nTwo!\n\nThree\n';
  expect(diffBlocks(before, after)).toEqual([
    { kind: 'same', markdown: 'One' },
    { kind: 'removed', markdown: 'Two' },
    { kind: 'added', markdown: 'Two!' },
    { kind: 'same', markdown: 'Three' },
  ]);
});

test('a details section stays in one piece', () => {
  const details = '<details>\n<summary>More</summary>\n\nInside\n\n</details>';
  expect(diffBlocks('One\n', `One\n\n${details}\n`)).toEqual([
    { kind: 'same', markdown: 'One' },
    { kind: 'added', markdown: details },
  ]);
});
