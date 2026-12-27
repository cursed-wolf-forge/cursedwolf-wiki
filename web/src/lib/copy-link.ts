import { showToast } from '#ui/toast.tsx';

export async function copyLink(path: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
    showToast({ text: 'Link copied' });
  } catch {
    showToast({ text: "Couldn't copy the link. Your browser blocked it.", tone: 'danger' });
  }
}
