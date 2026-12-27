import { useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { NodeSelection } from '@milkdown/kit/prose/state';
import { classNames } from '#ui/class-names.ts';
import type { VisualEditorProps } from './visual-editor-props.ts';
import readStyles from '../markdown/markdown-view.module.css';
import { ImageOptions } from './image-options.tsx';
import { readImageOptions } from './image-options-plugin.ts';
import { LinkPopover } from './link-popover.tsx';
import { getSlashMenu } from './slash-menu-plugin.ts';
import { SlashMenu } from './slash-menu.tsx';
import { TableMenus } from './table-menus.tsx';
import { VisualToolbar } from './visual-toolbar.tsx';
import { useWikiEditor } from './use-wiki-editor.ts';
import '@milkdown/kit/prose/view/style/prosemirror.css';
import styles from './visual-editor.module.css';
import { required } from './required.ts';

/** Edits a page's Markdown as it will look, and leaves the text of untouched blocks as it was. */
export function VisualEditor(props: VisualEditorProps) {
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [isActive, setActive] = useState(false);
  const { editor, portals } = useWikiEditor(host, props, {
    className: classNames(readStyles.markdown, styles.content),
    pickImages: () => required(picker.current).click(),
    focusToolbar: () => {
      const stop = root.current?.querySelector<HTMLElement>('[role="toolbar"] [tabindex="0"]');
      required(stop).focus();
    },
  });
  const drawn = useSyncExternalStore(portals.subscribe, portals.getSnapshot);

  const slashMenu = editor && getSlashMenu(editor.view.state);
  const selection = editor?.view.state.selection;
  const isImage =
    selection instanceof NodeSelection && selection.node.type.name.startsWith('image');
  const showsImageOptions =
    editor !== null && isImage && readImageOptions(editor.view.state) !== 'closed';

  return (
    <div
      ref={root}
      className={styles.editor}
      onFocus={() => setActive(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && document.hasFocus())
          setActive(false);
      }}
    >
      {editor && (
        <VisualToolbar ctx={editor.ctx} view={editor.view} blockTypes={editor.blockTypes} />
      )}
      <div ref={frame} className={styles.frame}>
        <div ref={host} />
        {editor && isActive && <TableMenus ctx={editor.ctx} view={editor.view} frame={frame} />}
      </div>
      {editor && slashMenu && (
        <SlashMenu view={editor.view} menu={slashMenu} onChoose={editor.chooseFromSlashMenu} />
      )}
      {editor && isActive && !slashMenu && !isImage && (
        <LinkPopover
          ctx={editor.ctx}
          view={editor.view}
          searchPages={props.searchPages}
          toTabUrl={props.toTabUrl}
        />
      )}
      {isActive && showsImageOptions && <ImageOptions view={editor.view} />}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          editor?.addImages([...required(event.currentTarget.files)]);
          event.currentTarget.value = '';
        }}
      />
      {drawn.map(({ id, container, content }) => createPortal(content, container, id))}
    </div>
  );
}
