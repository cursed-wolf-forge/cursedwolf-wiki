import { defaultSchema } from 'rehype-sanitize';
import { ALERT_KINDS, toAlertClass } from './alerts.ts';

const attributes = defaultSchema.attributes ?? {};

export const sanitizeSchema: typeof defaultSchema = {
  ...defaultSchema,
  attributes: {
    ...attributes,
    '*': [...(attributes['*'] ?? []), 'dataLine'],
    div: [
      ...(attributes.div ?? []),
      ['className', 'markdown-alert', ...ALERT_KINDS.map((kind) => toAlertClass(kind))],
    ],
    li: [...(attributes.li ?? []), 'dataTask'],
  },
};
