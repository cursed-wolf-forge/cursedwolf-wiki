import type { ZodMiniType } from 'zod/mini';

/** Reads a per-device preference. Anything missing or out of date gives the fallback. */
export function loadStored<Value>(
  name: string,
  schema: ZodMiniType<Value>,
  fallback: Value,
): Value {
  const text = localStorage.getItem(`wiki:${name}`);
  if (text === null) return fallback;
  const result = schema.safeParse(parseJson(text));
  return result.success ? result.data : fallback;
}

export function saveStored(name: string, value: unknown): void {
  localStorage.setItem(`wiki:${name}`, JSON.stringify(value));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
