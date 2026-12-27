import { useState } from 'react';
import { Button } from '#ui/button.tsx';
import { Notice } from '#ui/notice.tsx';
import { toRelativeTime } from '../../lib/format-time.ts';
import { TextDiff } from '../history/text-diff.tsx';
import { TextField } from '#ui/field.tsx';
import { MarkdownInput } from '../raw-editor/markdown-input.tsx';
import { ScreenHeader } from '../shell/screen-header.tsx';
import styles from './conflict-screen.module.css';
import { readTitle, setBody, setText, setTitle, splitFrontMatter } from './front-matter.ts';
import { DiscardDialog } from './discard-dialog.tsx';
import type { ConflictPage } from './session-api.ts';

type ConflictScreenProps = {
  path: string;
  title: string;
  theirs: ConflictPage;
  yours: string;
  onResolve: (markdown: string) => Promise<void>;
  onReturn: () => void;
};

export function ConflictScreen(props: ConflictScreenProps) {
  const { path, title, theirs, yours, onResolve, onReturn } = props;
  // The order in the tree and anything else above the text can only have changed on their side.
  const mine = setText(theirs.markdown, yours);
  const [result, setResult] = useState(mine);
  const resultTitle = readTitle(result);
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const resolve = async (markdown: string) => {
    setBusy(true);
    await onResolve(markdown);
  };
  return (
    <>
      <ScreenHeader path={path} title={title}>
        <Button onClick={onReturn} disabled={busy}>
          Back to editing
        </Button>
        <Button
          look="primary"
          busy={busy}
          disabled={busy || resultTitle?.trim() === ''}
          onClick={() => void resolve(result)}
        >
          {busy ? 'Saving…' : 'Save result'}
        </Button>
      </ScreenHeader>
      <main id="content" className={styles.screen}>
        <h1>You both changed the same lines</h1>
        <Notice tone="warning">
          {theirs.updatedBy} changed this page {toRelativeTime(theirs.updatedAt)}, while you were
          editing it. Nothing has been saved over. Choose a version, or combine them below.
        </Notice>
        <section>
          <div className={styles.heading}>
            <h2>What differs</h2>
            <div className={styles.choices}>
              <Button disabled={busy} onClick={() => setDropping(true)}>
                Keep theirs
              </Button>
              <Button disabled={busy} onClick={() => void resolve(mine)}>
                Keep mine
              </Button>
            </div>
          </div>
          <p>
            Lines marked − are only in {theirs.updatedBy}'s version. Lines marked + are only in
            yours.
          </p>
          <TextDiff before={toDiffText(theirs.markdown)} after={toDiffText(yours)} />
        </section>
        <section>
          <h2>Result</h2>
          <p>This starts as your version. Edit it until it says what the page should say.</p>
          {resultTitle !== null && (
            <TextField
              label="Title"
              autoComplete="off"
              value={resultTitle}
              error={resultTitle.trim() === '' ? 'Enter a title for the page.' : null}
              onChange={(next) => setResult(setTitle(result, next))}
            />
          )}
          <div className={styles.result}>
            <MarkdownInput
              source={splitFrontMatter(mine).body}
              label="Text"
              onChange={(body) => setResult((file) => setBody(file, body))}
            />
          </div>
        </section>
      </main>
      {dropping && (
        <DiscardDialog
          busy={busy}
          onClose={() => setDropping(false)}
          onDiscard={() => void resolve(theirs.markdown)}
        />
      )}
    </>
  );
}

function toDiffText(markdown: string): string {
  const title = readTitle(markdown);
  return title === null ? markdown : `Title: ${title}\n\n${splitFrontMatter(markdown).body}`;
}
