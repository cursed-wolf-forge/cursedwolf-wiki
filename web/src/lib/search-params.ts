/** Page options live in short query strings such as `?edit` and `?history&version=abc`. */
export function parseSearch(text: string): Record<string, string | true> {
  const params = [...new URLSearchParams(text)];
  return Object.fromEntries(params.map(([key, value]) => [key, value === '' ? true : value]));
}

export function stringifySearch(search: Record<string, unknown>): string {
  const params = Object.entries(search).flatMap(([key, value]) => {
    if (value === true || value === '') return [encodeURIComponent(key)];
    return typeof value === 'string'
      ? [`${encodeURIComponent(key)}=${encodeURIComponent(value)}`]
      : [];
  });
  return params.length === 0 ? '' : `?${params.join('&')}`;
}
