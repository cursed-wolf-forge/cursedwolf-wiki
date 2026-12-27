import { expect, test } from 'vitest';
import { parseLinkAddress } from './parse-link-address.ts';

test.each([
  ['example.org/a', 'https://example.org/a'],
  ['https://example.org', 'https://example.org'],
  ['me@example.org', 'mailto:me@example.org'],
  ['../beds/README.md#soil', '../beds/README.md#soil'],
  ['#soil', '#soil'],
])('reads %s as an address', (typed, address) => {
  expect(parseLinkAddress(typed)).toBe(address);
});

test.each(['', 'beds', 'rain barrel', 'javascript:alert(1)', 'data:text/html,x'])(
  'does not read "%s" as an address',
  (typed) => {
    expect(parseLinkAddress(typed)).toBeNull();
  },
);
