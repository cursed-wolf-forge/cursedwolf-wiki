import { sanitizeLinkHref } from '@milkdown/kit/preset/commonmark';

/** Reads typed text as a link address, or `null` when it is a search for a page. */
export function parseLinkAddress(text: string): string | null {
  const address = text.trim();
  if (address === '' || /\s/.test(address)) return null;
  if (/^(#|\.{0,2}\/)./.test(address) || /\.md(#.*)?$/i.test(address)) return address;
  if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return sanitizeLinkHref(address) || null;
  if (/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(address)) return `mailto:${address}`;
  return /^([a-z0-9-]+\.)+[a-z]{2,}([/?#:].*)?$/i.test(address) ? `https://${address}` : null;
}
