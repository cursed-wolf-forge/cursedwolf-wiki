import { Check, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { IconButton } from '#ui/button.tsx';
import styles from './page-picker.module.css';

type Option = { value: string; label: string; detail: string };

type PagePickerProps = {
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
};

/** A searchable list of pages that is always open, so the whole choice is in view. */
export function PagePicker({ label, options, value, onChange }: PagePickerProps) {
  const id = useId();
  const [query, setQuery] = useState('');
  const matches = options.filter((option) =>
    `${option.label} ${option.detail} ${option.value}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const [active, setActive] = useState(value);
  const activeIndex = matches.findIndex((option) => option.value === active);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [active, query]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const next = matches[(activeIndex + step + matches.length) % matches.length];
      if (next !== undefined) setActive(next.value);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = matches[activeIndex] ?? matches[0];
      if (chosen !== undefined) onChange(chosen.value);
    }
  };

  return (
    <div className={styles.picker}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.search}>
        <input
          id={id}
          data-autofocus
          type="text"
          role="combobox"
          aria-expanded
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex === -1 ? undefined : `${id}-${activeIndex}`}
          placeholder="Search pages"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {query !== '' && (
          <IconButton label="Clear search" onClick={() => setQuery('')}>
            <X size={16} aria-hidden />
          </IconButton>
        )}
      </div>
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} className={styles.list}>
        {matches.map((option, index) => (
          <li
            key={option.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={option.value === value}
            data-active={option.value === active || undefined}
            title={option.label}
            onClick={() => {
              setActive(option.value);
              onChange(option.value);
            }}
          >
            <span className={styles.check}>
              {option.value === value && <Check size={16} aria-hidden />}
            </span>
            <span className={styles.text}>
              {option.label}
              {option.detail !== '' && <small>{option.detail}</small>}
            </span>
          </li>
        ))}
      </ul>
      <p role="status" className={styles.count}>
        {matches.length === 0
          ? `No pages match "${query}". Check the spelling or clear the search.`
          : `${matches.length} ${matches.length === 1 ? 'place' : 'places'}`}
      </p>
    </div>
  );
}
