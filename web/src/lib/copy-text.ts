import { showToast } from '#ui/toast.tsx';

/** `what` names it in the message, such as "link". */
export async function copyText(text: string, what: string): Promise<void> {
  if ((await writeClipboard(text)) || copySelected(text)) {
    showToast({ text: `${what[0]?.toUpperCase()}${what.slice(1)} copied` });
  } else {
    showToast({ text: `Couldn't copy the ${what}. Your browser blocked it.`, tone: 'danger' });
  }
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Browsers have no clipboard API on a plain http address, but this older way works there. */
function copySelected(text: string): boolean {
  const before = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.style.cssText = 'position: fixed; top: 0; opacity: 0';
  document.body.append(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  return copied;
}
