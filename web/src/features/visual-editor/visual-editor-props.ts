import type { FoundPage } from '../editing/use-page-search.ts';
import type { Place } from '../editing/reading-place.ts';

export type VisualEditorProps = {
  /** Markdown body without front matter. Changing it after mount has no effect; remount with a new `key`. */
  source: string;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<{ markdownPath: string }>;
  resolveUrl: (markdownUrl: string) => string;
  /** Where a link opens in its own tab, or null when it cannot be opened. */
  toTabUrl: (href: string) => string | null;
  searchPages: (query: string) => FoundPage[];
  autoFocus?: boolean;
  /** The place to open at, as a line of `source`. Read once, when the editor opens. */
  start?: () => Place;
};
