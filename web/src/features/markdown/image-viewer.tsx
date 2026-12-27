import { X } from 'lucide-react';
import { IconButton } from '#ui/button.tsx';
import { useModal } from '#ui/dialog.tsx';
import styles from './image-viewer.module.css';

type ImageViewerProps = { src: string; alt: string; onClose: () => void };

export function ImageViewer({ src, alt, onClose }: ImageViewerProps) {
  const ref = useModal();
  const close = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      aria-label={alt === '' ? 'Image' : alt}
      className={styles.viewer}
      onClose={onClose}
      onClick={close}
    >
      <img src={src} alt={alt} />
      <IconButton label="Close" className={styles.close} onClick={close}>
        <X size={20} aria-hidden />
      </IconButton>
    </dialog>
  );
}
