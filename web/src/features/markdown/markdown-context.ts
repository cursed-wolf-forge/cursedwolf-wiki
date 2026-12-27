import { createContext } from 'react';
import type { PageLocation } from '../../lib/page-links.ts';

export const MarkdownContext = createContext<{
  location: PageLocation;
  onToggleTask: ((offset: number) => void) | undefined;
  linksInNewTab: boolean;
  enlarge: (image: { src: string; alt: string }) => void;
}>({ location: { path: '' }, onToggleTask: undefined, linksInNewTab: false, enlarge: () => {} });
