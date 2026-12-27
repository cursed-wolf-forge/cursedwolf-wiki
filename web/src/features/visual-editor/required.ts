/** Reads a value that is always there, though its type can't say so. Throws if that is ever wrong. */
export function required<T>(value: T): NonNullable<T> {
  if (value === null || value === undefined) throw new Error('A required value is missing');
  return value;
}
