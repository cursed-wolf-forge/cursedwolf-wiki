import { EditorView } from '@codemirror/view';
import { useEffect, useEffectEvent, useRef } from 'react';
import { toMarkdownSetup } from './markdown-setup.ts';
import styles from './markdown-input.module.css';

type MarkdownInputProps = { source: string; label: string; onChange: (markdown: string) => void };

/** Plain Markdown text with highlighting and nothing around it. */
export function MarkdownInput({ source, label, onChange }: MarkdownInputProps) {
  const host = useRef<HTMLDivElement>(null);
  const change = useEffectEvent(onChange);
  useEffect(() => {
    if (host.current === null) return;
    const view = new EditorView({
      parent: host.current,
      doc: source,
      extensions: [
        toMarkdownSetup(label),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) change(update.state.doc.toString());
        }),
      ],
    });
    return () => view.destroy();
    // oxlint-disable-next-line react/exhaustive-deps -- the source is only where editing starts
  }, [label]);
  return <div ref={host} className={styles.input} />;
}
