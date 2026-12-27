import { useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Dialog } from '#ui/dialog.tsx';
import { TextField } from '#ui/field.tsx';
import type { FoundPage } from '../editing/use-page-search.ts';
import styles from './link-dialog.module.css';

type LinkDialogProps = {
  searchPages: (query: string) => FoundPage[];
  /** The selected text, or nothing when the link needs its own. */
  text: string;
  onLink: (link: { address: string; text: string }) => void;
  onClose: () => void;
};

export function LinkDialog({ searchPages, text, onLink, onClose }: LinkDialogProps) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const pages = searchPages(query);
  const address = toAddress(query);
  const choose = (link: { address: string; text: string }) => {
    onClose();
    onLink(link);
  };
  const submit = () => {
    const first = pages[0];
    if (address !== null) choose({ address, text: text || query.trim() });
    else if (first !== undefined && query.trim() !== '') toPage(first);
    else setError('Type part of a page title, or paste a web address such as https://example.com.');
  };
  const toPage = (page: FoundPage) =>
    choose({ address: page.markdownPath, text: text || page.title });

  return (
    <Dialog
      title="Add a link"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" onClick={submit}>
            Add link
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField
          data-autofocus
          label="Page title or web address"
          autoComplete="off"
          value={query}
          error={error}
          onChange={(value) => {
            setQuery(value);
            setError(null);
          }}
        />
      </form>
      {address === null && (
        <>
          <ul aria-label="Pages" className={styles.pages}>
            {pages.map((page) => (
              <li key={page.markdownPath}>
                <button type="button" onClick={() => toPage(page)}>
                  <span>{page.title}</span>
                  {page.section !== '' && <small>{page.section}</small>}
                </button>
              </li>
            ))}
          </ul>
          <p role="status">
            {pages.length === 0 && `No pages match "${query}". Check the spelling.`}
          </p>
        </>
      )}
    </Dialog>
  );
}

function toAddress(text: string): string | null {
  const address = text.trim();
  if (/^(https?:\/\/|mailto:|#)\S+$/i.test(address)) return address;
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(address) ? `https://${address}` : null;
}
