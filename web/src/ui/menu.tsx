import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  use,
  useId,
  useRef,
  useState,
} from 'react';
import { classNames } from './class-names.ts';
import styles from './menu.module.css';

const CloseMenu = createContext<() => void>(() => {});

type MenuProps = {
  label: string;
  trigger: (props: ComponentProps<'button'>) => ReactNode;
  children: ReactNode;
};

/** A button that opens a list of actions, built on the native popover. */
export function Menu({ label, trigger, children }: MenuProps) {
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => popover.current?.hidePopover();

  return (
    <>
      {trigger({
        ref: button,
        popoverTarget: id,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
      })}
      <div
        ref={popover}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className={styles.menu}
        onBeforeToggle={(event) => {
          if (event.newState === 'open' && button.current !== null)
            place(event.currentTarget, button.current);
        }}
        onToggle={(event) => {
          setOpen(event.newState === 'open');
          if (event.newState === 'open') focusItem(event.currentTarget, 0);
        }}
        onKeyDown={moveFocus}
      >
        {open && <CloseMenu value={close}>{children}</CloseMenu>}
      </div>
    </>
  );
}

type MenuItemProps = {
  icon?: ReactNode;
  onSelect: () => void;
  children: ReactNode;
  danger?: boolean;
  checked?: boolean;
  shortcut?: string;
};

export function MenuItem({ icon, onSelect, children, danger, checked, shortcut }: MenuItemProps) {
  const close = use(CloseMenu);
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      tabIndex={-1}
      className={classNames(styles.item, danger && styles.danger, checked && styles.checked)}
      onClick={() => {
        close();
        onSelect();
      }}
    >
      <span className={styles.icon} aria-hidden>
        {icon}
      </span>
      <span className={styles.text}>{children}</span>
      {shortcut !== undefined && <kbd className={styles.shortcut}>{shortcut}</kbd>}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className={styles.separator} />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className={styles.label}>{children}</div>;
}

function place(menu: HTMLElement, button: HTMLElement): void {
  const box = button.getBoundingClientRect();
  const below = window.innerHeight - box.bottom;
  const opensUp = below < 320 && box.top > below;
  menu.style.setProperty('top', opensUp ? 'auto' : `${box.bottom + 4}px`);
  menu.style.setProperty('bottom', opensUp ? `${window.innerHeight - box.top + 4}px` : 'auto');
  const alignsRight = box.left + 240 > window.innerWidth;
  const right = Math.max(8, document.documentElement.clientWidth - box.right);
  menu.style.setProperty('left', alignsRight ? 'auto' : `${box.left}px`);
  menu.style.setProperty('right', alignsRight ? `${right}px` : 'auto');
  menu.style.setProperty('max-height', `${Math.max(below, box.top) - 16}px`);
}

function focusItem(menu: HTMLElement, index: number): void {
  const items = menu.querySelectorAll<HTMLElement>('[role^="menuitem"]');
  requestAnimationFrame(() => items.item(index)?.focus());
}

function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const current = items.findIndex((item) => item === document.activeElement);
  const next = {
    ArrowDown: (current + 1) % items.length,
    ArrowUp: (current - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (event.key === 'Tab') event.currentTarget.hidePopover();
  if (next === undefined) return;
  event.preventDefault();
  items[next]?.focus();
}
