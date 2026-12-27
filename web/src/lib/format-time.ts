const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

const UNITS = [
  { unit: 'year', seconds: 31_536_000 },
  { unit: 'month', seconds: 2_592_000 },
  { unit: 'week', seconds: 604_800 },
  { unit: 'day', seconds: 86_400 },
  { unit: 'hour', seconds: 3600 },
  { unit: 'minute', seconds: 60 },
] as const;

export function toRelativeTime(iso: string, now = Date.now()): string {
  const seconds = (new Date(iso).getTime() - now) / 1000;
  const scale = UNITS.find((candidate) => Math.abs(seconds) >= candidate.seconds);
  return scale === undefined
    ? 'just now'
    : relative.format(Math.round(seconds / scale.seconds), scale.unit);
}

export function toFullTime(iso: string): string {
  const day = new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' });
  return `${day}, ${toClockTime(iso)}`;
}

export function toClockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** A clock time today, and a date with a time on any other day. */
export function toShortTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const time = toClockTime(iso);
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time}`;
}
