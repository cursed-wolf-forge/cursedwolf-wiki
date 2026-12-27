import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';

export const ALERT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const;

export type AlertKind = (typeof ALERT_KINDS)[number];

export function toAlertClass(kind: AlertKind): string {
  return `markdown-alert-${kind}`;
}

/** Turns a quote that starts with a line such as `[!NOTE]` into an alert, as GitHub does. */
export function markAlerts(root: Root): void {
  visit(root, 'blockquote', (quote) => {
    const paragraph = quote.children[0];
    if (paragraph?.type !== 'paragraph') return;
    const text = paragraph.children[0];
    if (text?.type !== 'text') return;
    const marker = /^\[!(\w+)\][ \t]*(\n|$)/.exec(text.value);
    const kind = ALERT_KINDS.find((candidate) => candidate === marker?.[1]?.toLowerCase());
    if (marker === null || kind === undefined) return;
    if (
      marker[2] === '' &&
      paragraph.children.length > 1 &&
      paragraph.children[1]?.type !== 'break'
    )
      return;

    text.value = text.value.slice(marker[0].length);
    if (text.value === '') paragraph.children.shift();
    if (paragraph.children[0]?.type === 'break') paragraph.children.shift();
    if (paragraph.children.length === 0) quote.children.shift();
    quote.data = {
      hName: 'div',
      hProperties: { className: ['markdown-alert', toAlertClass(kind)] },
    };
  });
}
