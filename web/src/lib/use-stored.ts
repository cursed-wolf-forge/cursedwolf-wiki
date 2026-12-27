import { useState } from 'react';
import type { ZodMiniType } from 'zod/mini';
import { loadStored, saveStored } from './stored.ts';

export function useStored<Value>(
  name: string,
  schema: ZodMiniType<Value>,
  fallback: Value,
): [Value, (value: Value) => void] {
  const [value, setValue] = useState(() => loadStored(name, schema, fallback));
  const change = (next: Value) => {
    setValue(next);
    saveStored(name, next);
  };
  return [value, change];
}
