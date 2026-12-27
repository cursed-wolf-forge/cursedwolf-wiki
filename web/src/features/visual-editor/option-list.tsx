/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/prefer-tag-over-role --
   The list belongs to a field that keeps the focus and handles the keys, which no HTML tag does. */
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import styles from './visual-editor.module.css';

type OptionListProps<T> = {
  id: string;
  label: string;
  options: T[];
  active: number;
  toKey: (option: T) => string;
  onActivate: (index: number) => void;
  onChoose: (option: T) => void;
  children: (option: T) => ReactNode;
};

/** The options of a field. The field points at the active one with `toOptionId`. */
export function OptionList<T>(props: OptionListProps<T>) {
  const { id, label, options, active, toKey, onActivate, onChoose, children } = props;
  const activeId = toOptionId(id, active);

  useEffect(() => {
    document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  return (
    <div role="listbox" id={id} aria-label={label} className={styles.options}>
      {options.map((option, index) => (
        <div
          key={toKey(option)}
          id={toOptionId(id, index)}
          role="option"
          aria-selected={index === active}
          tabIndex={-1}
          className={styles.option}
          onMouseDown={(event) => event.preventDefault()}
          onMouseMove={() => index !== active && onActivate(index)}
          onClick={() => onChoose(option)}
        >
          {children(option)}
        </div>
      ))}
    </div>
  );
}

export function toOptionId(listId: string, index: number): string {
  return `${listId}-${index}`;
}
