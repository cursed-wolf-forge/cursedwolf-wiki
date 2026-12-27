import { type ComponentProps, use } from 'react';
import { MarkdownContext } from './markdown-context.ts';
import styles from './task-box.module.css';

type TaskBoxProps = ComponentProps<'input'> & { 'data-task'?: number | string };

export function TaskBox({ 'data-task': offset, checked, 'aria-label': label }: TaskBoxProps) {
  const { onToggleTask } = use(MarkdownContext);
  const editable = onToggleTask !== undefined && offset !== undefined;
  return (
    <input
      type="checkbox"
      className={styles.box}
      checked={checked === true}
      disabled={!editable}
      aria-label={label ?? 'Task'}
      onChange={() => {
        if (editable) onToggleTask(Number(offset));
      }}
    />
  );
}
