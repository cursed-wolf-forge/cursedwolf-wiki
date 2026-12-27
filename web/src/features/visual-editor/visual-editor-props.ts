export type VisualEditorProps = {
  /** Markdown body without front matter. Changing it after mount has no effect; remount with a new `key`. */
  source: string;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<{ markdownPath: string }>;
  resolveUrl: (markdownUrl: string) => string;
  searchPages: (query: string) => { title: string; markdownPath: string }[];
  autoFocus?: boolean;
};
