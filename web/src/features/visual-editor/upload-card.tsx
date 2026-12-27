import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { Button } from '#ui/button.tsx';
import styles from './visual-editor.module.css';

type UploadCardProps = {
  name: string;
  previewUrl: string;
  error: string | null;
  onRetry: () => void;
  onRemove: () => void;
};

/** An image that is not on the server yet, with what is happening to it. */
export function UploadCard({ name, previewUrl, error, onRetry, onRemove }: UploadCardProps) {
  return (
    <span className={styles.upload}>
      <img src={previewUrl} alt="" />
      {error === null ? (
        <output className={styles.uploadStatus}>
          <LoaderCircle size={18} className={styles.spinner} aria-hidden />
          <span className={styles.uploadName} title={name}>
            Uploading {name}
          </span>
        </output>
      ) : (
        <span role="alert" className={styles.uploadStatus} data-failed>
          <TriangleAlert size={18} aria-hidden />
          <span className={styles.uploadError}>
            <strong>{name} was not uploaded.</strong> {error}
          </span>
          <Button onClick={onRetry}>Retry</Button>
          <Button look="quiet" onClick={onRemove}>
            Remove
          </Button>
        </span>
      )}
    </span>
  );
}
