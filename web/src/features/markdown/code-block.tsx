import { Copy } from 'lucide-react';
import { type ComponentProps, useRef } from 'react';
import { IconButton } from '#ui/button.tsx';
import { copyText } from '../../lib/copy-text.ts';
import styles from './code-block.module.css';
import { ScrollBox } from './scroll-box.tsx';

export function CodeBlock(props: ComponentProps<'pre'>) {
  const code = useRef<HTMLPreElement>(null);
  const copy = () => void copyText(code.current?.textContent.replace(/\n$/, '') ?? '', 'code');
  return (
    <ScrollBox
      label="Code"
      action={
        <IconButton label="Copy code" className={styles.copy} onClick={copy}>
          <Copy size={16} aria-hidden />
        </IconButton>
      }
    >
      <pre {...props} ref={code} />
    </ScrollBox>
  );
}
