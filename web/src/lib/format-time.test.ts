import { expect, test } from 'vitest';
import { toClockTime, toFullTime, toShortTime } from './format-time.ts';

test('every way to show a time uses the same clock', () => {
  const morning = new Date(2026, 4, 3, 9, 5).toISOString();
  const clock = toClockTime(morning);
  expect(toFullTime(morning).endsWith(clock)).toBe(true);
  expect(toShortTime(morning, new Date(2026, 4, 3, 18))).toBe(clock);
  expect(toShortTime(morning, new Date(2026, 4, 4)).endsWith(clock)).toBe(true);
});
