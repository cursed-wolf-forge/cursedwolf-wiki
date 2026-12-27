/** GitHub prefixes ids that come from the page's own HTML and footnotes, but not links to them. */
export function scrollToSection(hash: string): boolean {
  const id = decodeURIComponent(hash);
  const section = document.getElementById(id) ?? document.getElementById(`user-content-${id}`);
  if (section === null) return false;
  section.scrollIntoView();
  section.focus({ preventScroll: true });
  return true;
}
