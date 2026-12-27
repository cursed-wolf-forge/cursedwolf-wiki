import { CircleAlert, Info, Lightbulb, MessageSquareWarning, TriangleAlert } from 'lucide-react';
import type { ComponentProps } from 'react';
import { classNames } from '#ui/class-names.ts';
import { ALERT_KINDS, toAlertClass } from './alerts.ts';
import styles from './alert.module.css';

const LOOKS = {
  note: { label: 'Note', Icon: Info },
  tip: { label: 'Tip', Icon: Lightbulb },
  important: { label: 'Important', Icon: MessageSquareWarning },
  warning: { label: 'Warning', Icon: TriangleAlert },
  caution: { label: 'Caution', Icon: CircleAlert },
};

/** Draws alerts. Every other `div` in a page passes through. */
export function Alert({ className, children, ...props }: ComponentProps<'div'>) {
  const names = className?.split(' ') ?? [];
  const kind = ALERT_KINDS.find((candidate) => names.includes(toAlertClass(candidate)));
  if (kind === undefined) return <div {...props}>{children}</div>;
  const { label, Icon } = LOOKS[kind];
  return (
    <div
      {...props}
      role="note"
      aria-label={label}
      className={classNames(styles.alert, styles[kind])}
    >
      <p className={styles.label}>
        <Icon size={16} aria-hidden />
        {label}
      </p>
      {children}
    </div>
  );
}
