/** Loads the editors ahead of need, such as when the pointer rests on Edit. */
export function loadEditScreen() {
  return import('./edit-screen.tsx');
}
