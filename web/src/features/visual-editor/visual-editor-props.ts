export type VisualEditorProps = {
  /** Markdown body without front matter. Changing it after mount has no effect; remount with a new `key`. */
  source: string;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<{ markdownPath: string }>;
  resolveUrl: (markdownUrl: string) => string;
  /** Where a link opens in its own tab, or null when it cannot be opened. */
  toTabUrl: (href: string) => string | null;
  searchPages: (query: string) => { title: string; markdownPath: string }[];
  autoFocus?: boolean;
};
