import type { Ctx } from '@milkdown/kit/ctx';
import type { EditorView } from '@milkdown/kit/prose/view';
import { commandsCtx } from '@milkdown/kit/core';
import { findLink, removeLinkCommand, setLinkCommand } from '@milkdown/kit/preset/commonmark';
import { ExternalLink, FileText, Globe, Pencil, Unlink, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { IconButton } from '#ui/button.tsx';
import { VisuallyHidden } from '#ui/visually-hidden.tsx';
import type { VisualEditorProps } from './visual-editor-props.ts';
import { isLinkEditorOpen, setLinkEditorOpen } from './link-editor-plugin.ts';
import { parseLinkAddress } from './parse-link-address.ts';
import { usePopoverPosition } from './use-popover-position.ts';
import styles from './visual-editor.module.css';
import { OptionList, toOptionId } from './option-list.tsx';
import { required } from './required.ts';

type LinkPopoverProps = {
  ctx: Ctx;
  view: EditorView;
  searchPages: VisualEditorProps['searchPages'];
  toTabUrl: VisualEditorProps['toTabUrl'];
};

/** Shows where the link at the cursor goes, and the box that sets it. */
export function LinkPopover({ ctx, view, searchPages, toTabUrl }: LinkPopoverProps) {
  const { state } = view;
  const link = findLink(state, required(state.schema.marks.link));
  if (isLinkEditorOpen(state)) {
    return (
      <LinkEditor
        view={view}
        address={link?.href ?? ''}
        searchPages={searchPages}
        onChoose={({ href, text }) => {
          ctx.get(commandsCtx).call(setLinkCommand.key, { href, text });
          setLinkEditorOpen(view, false);
          view.focus();
        }}
        onClose={() => {
          setLinkEditorOpen(view, false);
          view.focus();
        }}
      />
    );
  }
  if (!link || !state.selection.empty) return null;
  return (
    <LinkPreview
      view={view}
      from={link.from}
      href={link.href}
      tabUrl={toTabUrl(link.href)}
      onRemove={() => {
        ctx.get(commandsCtx).call(removeLinkCommand.key);
        view.focus();
      }}
    />
  );
}

type LinkPreviewProps = {
  view: EditorView;
  from: number;
  href: string;
  tabUrl: string | null;
  onRemove: () => void;
};

function LinkPreview({ view, from, href, tabUrl, onRemove }: LinkPreviewProps) {
  const ref = usePopoverPosition(() => view.coordsAtPos(from));
  return (
    <div ref={ref} popover="manual" className={styles.linkPreview}>
      <span className={styles.address} title={href}>
        {href}
      </span>
      {tabUrl !== null && (
        <a
          href={tabUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open link in a new tab"
          title="Open link in a new tab"
          className={styles.openLink}
        >
          <ExternalLink size={16} aria-hidden />
        </a>
      )}
      <IconButton label="Edit link" onClick={() => setLinkEditorOpen(view, true)}>
        <Pencil size={16} aria-hidden />
      </IconButton>
      <IconButton label="Remove link" onClick={onRemove}>
        <Unlink size={16} aria-hidden />
      </IconButton>
    </div>
  );
}

type Option = { href: string; text: string; detail: string; isPage: boolean };

type LinkEditorProps = {
  view: EditorView;
  address: string;
  searchPages: VisualEditorProps['searchPages'];
  onChoose: (option: Option) => void;
  onClose: () => void;
};

function LinkEditor({ view, address, searchPages, onChoose, onClose }: LinkEditorProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [text, setText] = useState(address);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const ref = usePopoverPosition<HTMLDialogElement>(() =>
    view.coordsAtPos(view.state.selection.from),
  );
  useEffect(() => required(input.current).select(), []);

  const typedAddress = parseLinkAddress(text);
  const pages = searchPages(typedAddress === null ? text.trim() : '');
  const options: Option[] = pages.map(({ title, section, markdownPath }) => ({
    href: markdownPath,
    text: title,
    detail: section,
    isPage: true,
  }));
  if (typedAddress !== null) {
    const own = {
      href: typedAddress,
      text: typedAddress,
      detail: 'Use this address',
      isPage: false,
    };
    options.unshift(own);
  }
  const count = pages.length === 1 ? '1 page' : `${pages.length} pages`;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    if (event.nativeEvent.isComposing || options.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + options.length) % options.length);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      onChoose(required(options[active]));
    }
  };

  return (
    <dialog
      ref={ref}
      popover="manual"
      aria-label="Link"
      className={styles.linkEditor}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        const inside = event.currentTarget.contains(event.relatedTarget);
        if (!inside && document.hasFocus()) setLinkEditorOpen(view, false);
      }}
    >
      <label htmlFor={`${id}-input`} className={styles.fieldLabel}>
        Page title or web address
      </label>
      <div className={styles.field}>
        <input
          ref={input}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={options.length > 0 ? toOptionId(listId, active) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
        />
        {text !== '' && (
          <IconButton
            label="Clear"
            onClick={() => {
              setText('');
              setActive(0);
              required(input.current).focus();
            }}
          >
            <X size={16} aria-hidden />
          </IconButton>
        )}
      </div>
      <OptionList
        id={listId}
        label="Pages"
        options={options}
        active={active}
        toKey={(option) => `${option.isPage}-${option.href}`}
        onActivate={setActive}
        onChoose={onChoose}
      >
        {(option) => (
          <>
            {option.isPage ? <FileText size={18} aria-hidden /> : <Globe size={18} aria-hidden />}
            <span className={styles.optionText}>
              <span title={option.text}>{option.text}</span>
              {option.detail !== '' && <small title={option.detail}>{option.detail}</small>}
            </span>
          </>
        )}
      </OptionList>
      {options.length === 0 && (
        <p className={styles.empty}>
          No pages match "{text.trim()}". Check the spelling, or paste a web address.
        </p>
      )}
      <output className={options.length === 0 ? undefined : styles.count}>
        {options.length === 0 ? <VisuallyHidden>No pages</VisuallyHidden> : count}
      </output>
    </dialog>
  );
}
