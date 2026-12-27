import { copyText } from './copy-text.ts';

export function copyLink(path: string): Promise<void> {
  return copyText(new URL(path, window.location.origin).href, 'link');
}
