import { type ComponentProps, use, useState } from 'react';
import { resolveFileUrl } from '../../lib/page-links.ts';
import { loadImageSize, saveImageSize } from './image-sizes.ts';
import { MarkdownContext } from './markdown-context.ts';
import styles from './markdown-image.module.css';

export function MarkdownImage({ src, alt = '', width, height, ...props }: ComponentProps<'img'>) {
  const { location, enlarge } = use(MarkdownContext);
  const url = typeof src === 'string' ? resolveFileUrl(location, src) : '';
  const [size] = useState(() => loadImageSize(url));
  const [failed, setFailed] = useState(false);

  if (failed || url === '') {
    return <span className={styles.missing}>Image not found{alt === '' ? '' : `: ${alt}`}</span>;
  }
  return (
    <button
      type="button"
      className={styles.enlarge}
      aria-label={alt === '' ? 'Enlarge image' : `Enlarge image: ${alt}`}
      onClick={(event) => {
        event.preventDefault();
        enlarge({ src: url, alt });
      }}
    >
      <img
        {...props}
        src={url}
        alt={alt}
        width={width ?? size?.width}
        height={height ?? (width === undefined ? size?.height : undefined)}
        decoding="async"
        className={styles.image}
        onLoad={(event) => saveImageSize(url, event.currentTarget)}
        onError={() => setFailed(true)}
      />
    </button>
  );
}
