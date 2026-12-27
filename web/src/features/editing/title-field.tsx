import { useEffect, useRef } from 'react';
import styles from './title-field.module.css';

type TitleFieldProps = {
  title: string;
  onChange: (title: string) => void;
  onLeave: () => void;
  autoFocus: boolean;
  error: string | null;
};

export function TitleField({ title, onChange, onLeave, autoFocus, error }: TitleFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (error !== null) field.current?.focus();
  }, [error]);

  return (
    <div className={styles.field}>
      <textarea
        ref={field}
        aria-label="Page title"
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : 'title-error'}
        placeholder="Page title"
        rows={1}
        value={title}
        className={styles.title}
        onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!event.ctrlKey && !event.metaKey) onLeave();
        }}
      />
      {error !== null && (
        <p id="title-error" className={styles.error}>
          Error: {error}
        </p>
      )}
    </div>
  );
}
