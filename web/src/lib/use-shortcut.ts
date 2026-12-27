import { useEffect, useEffectEvent } from 'react';

type Shortcut = {
  key: string;
  mod?: boolean;
  shift?: boolean;
  /** Takes the key before the focused editor can use it for something else. */
  first?: boolean;
};

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

export const MOD_LABEL = isMac ? '⌘' : 'Ctrl';

/** Single-key shortcuts are ignored while a field has focus or a dialog is open. */
export function useShortcut(shortcut: Shortcut, run: () => void, enabled = true): void {
  const { key, mod = false, shift = false, first = false } = shortcut;
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const modPressed = isMac ? event.metaKey : event.ctrlKey;
    if (event.defaultPrevented || event.altKey || event.key.toLowerCase() !== key) return;
    if (mod !== modPressed || (mod && shift !== event.shiftKey)) return;
    if (!mod && (isTyping(event.target) || document.querySelector('dialog[open]') !== null)) return;
    event.preventDefault();
    if (first) event.stopPropagation();
    run();
  });
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('keydown', onKeyDown, first);
    return () => window.removeEventListener('keydown', onKeyDown, first);
  }, [enabled, first]);
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))
  );
}
