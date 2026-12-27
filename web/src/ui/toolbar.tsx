import { ChevronDown, type LucideIcon } from 'lucide-react';
import {
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import { useKeyboardInset } from '../lib/use-keyboard-inset.ts';
import { IconButton } from './button.tsx';
import styles from './toolbar.module.css';

type ToolbarProps = { label: string; onEscape: () => void; children: ReactNode };

/**
 * One Tab stop, with the arrow keys moving between its buttons. Clicking a button leaves the focus
 * in the editor. On a phone the bar sits above the keyboard.
 */
export function Toolbar({ label, onEscape, children }: ToolbarProps) {
  const bar = useRef<HTMLDivElement>(null);
  const keyboardInset = useKeyboardInset();

  useEffect(() => {
    if (bar.current === null) return;
    const buttons = listButtons(bar.current);
    if (buttons.some((button) => button.getAttribute('tabindex') === '0')) return;
    if (buttons[0] !== undefined) makeOnlyStop(buttons, buttons[0]);
  });

  return (
    <div
      ref={bar}
      role="toolbar"
      tabIndex={-1}
      aria-label={label}
      className={styles.toolbar}
      style={{ '--keyboard-inset': `${keyboardInset}px` } as CSSProperties}
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onEscape();
        else moveFocus(event);
      }}
      onFocus={(event) => {
        const buttons = listButtons(event.currentTarget);
        const target: EventTarget = event.target;
        const button = buttons.find((candidate) => candidate === target);
        if (button !== undefined) makeOnlyStop(buttons, button);
      }}
    >
      {children}
    </div>
  );
}

type ToolbarButtonProps = {
  label: string;
  Icon: LucideIcon;
  pressed?: boolean;
  /** Why the button does nothing here, such as "Not available in a table". */
  unavailable?: string | null;
  onClick: () => void;
};

export function ToolbarButton(props: ToolbarButtonProps) {
  const { label, Icon, pressed, unavailable = null, onClick } = props;
  return (
    <IconButton
      label={label}
      aria-pressed={pressed}
      aria-disabled={unavailable !== null || undefined}
      title={unavailable === null ? label : `${label}. ${unavailable}`}
      className={pressed ? styles.pressed : undefined}
      onClick={() => {
        if (unavailable === null) onClick();
      }}
    >
      <Icon size={18} aria-hidden />
    </IconButton>
  );
}

type TextStyleButtonProps = ComponentProps<'button'> & { current: string };

/** Opens the menu of text styles, and names the one at the cursor. */
export function TextStyleButton({ current, title, ...props }: TextStyleButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={styles.style}
      title={title ?? 'Text style'}
      aria-label={`Text style, ${current}`}
    >
      {current}
      <ChevronDown size={14} aria-hidden />
    </button>
  );
}

export function ToolbarSeparator() {
  return <hr aria-orientation="vertical" className={styles.separator} />;
}

function listButtons(bar: HTMLElement): HTMLButtonElement[] {
  return [...bar.querySelectorAll<HTMLButtonElement>(':scope > button')];
}

function makeOnlyStop(buttons: HTMLButtonElement[], stop: HTMLButtonElement): void {
  for (const button of buttons) button.tabIndex = button === stop ? 0 : -1;
}

function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const buttons = listButtons(event.currentTarget).filter((button) => !button.disabled);
  const current = buttons.findIndex((button) => button === event.target);
  if (current === -1) return;
  const next = {
    ArrowRight: (current + 1) % buttons.length,
    ArrowLeft: (current - 1 + buttons.length) % buttons.length,
    Home: 0,
    End: buttons.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  buttons[next]?.focus();
}
