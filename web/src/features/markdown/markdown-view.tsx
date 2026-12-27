import type { Root } from 'hast';
import { type ComponentProps, memo, type ReactNode, useMemo, useState } from 'react';
import rehypeReact from 'rehype-react';
import * as jsxRuntime from 'react/jsx-runtime';
import { unified } from 'unified';
import type { PageLocation } from '../../lib/page-links.ts';
import { Alert } from './alert.tsx';
import { HeadingLink } from './heading-link.tsx';
import { ImageViewer } from './image-viewer.tsx';
import { MarkdownContext } from './markdown-context.ts';
import { MarkdownImage } from './markdown-image.tsx';
import { MarkdownLink } from './markdown-link.tsx';
import { ScrollBox } from './scroll-box.tsx';
import { TaskBox } from './task-box.tsx';
import styles from './markdown-view.module.css';

type MarkdownViewProps = {
  tree: Root;
  location: PageLocation;
  onToggleTask?: (offset: number) => void;
  linksInNewTab?: boolean;
};

export const MarkdownView = memo(function MarkdownView(props: MarkdownViewProps) {
  const { tree, location, onToggleTask, linksInNewTab = false } = props;
  const [image, setImage] = useState<{ src: string; alt: string } | null>(null);
  const content = useMemo(() => toElements(tree), [tree]);
  const { path, draftId } = location;
  const context = useMemo(
    () => ({
      location: draftId === undefined ? { path } : { path, draftId },
      onToggleTask,
      linksInNewTab,
      enlarge: setImage,
    }),
    [path, draftId, onToggleTask, linksInNewTab],
  );
  return (
    <MarkdownContext value={context}>
      <div className={styles.markdown}>{content}</div>
      {image !== null && <ImageViewer {...image} onClose={() => setImage(null)} />}
    </MarkdownContext>
  );
});

function toElements(tree: Root): ReactNode {
  return unified()
    .use(rehypeReact, {
      Fragment: jsxRuntime.Fragment,
      jsx: jsxRuntime.jsx,
      jsxs: jsxRuntime.jsxs,
      components: {
        a: MarkdownLink,
        img: MarkdownImage,
        input: TaskBox,
        div: Alert,
        table: Table,
        pre: CodeBlock,
        h1: (props: ComponentProps<'h2'>) => <HeadingLink level="h2" {...props} />,
        h2: (props: ComponentProps<'h2'>) => <HeadingLink level="h2" {...props} />,
        h3: (props: ComponentProps<'h3'>) => <HeadingLink level="h3" {...props} />,
        h4: (props: ComponentProps<'h4'>) => <HeadingLink level="h4" {...props} />,
        h5: (props: ComponentProps<'h5'>) => <HeadingLink level="h5" {...props} />,
        h6: (props: ComponentProps<'h6'>) => <HeadingLink level="h6" {...props} />,
      },
    })
    .stringify(tree);
}

function Table(props: ComponentProps<'table'>) {
  return (
    <ScrollBox label="Table">
      <table {...props} />
    </ScrollBox>
  );
}

function CodeBlock(props: ComponentProps<'pre'>) {
  return (
    <ScrollBox label="Code">
      <pre {...props} />
    </ScrollBox>
  );
}
