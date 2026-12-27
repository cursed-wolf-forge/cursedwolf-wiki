import { type RefObject, useLayoutEffect, useRef } from 'react';
import { required } from './required.ts';

export type Anchor = { left: number; top: number; bottom: number };

const GAP = 6;
const EDGE = 8;

/** Shows an element in the top layer beside a place in the text, inside the visible area. */
export function usePopoverPosition<T extends HTMLElement = HTMLDivElement>(
  getAnchor: () => Anchor,
): RefObject<T | null> {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const element = required(ref.current);
    if (!element.matches(':popover-open')) element.showPopover();

    const viewport = required(window.visualViewport);
    const place = () => {
      const anchor = getAnchor();
      const top = viewport.offsetTop;
      const bottom = top + viewport.height;
      element.style.maxHeight = '';
      const { width, height } = element.getBoundingClientRect();
      const below = bottom - anchor.bottom - GAP - EDGE;
      const above = anchor.top - top - GAP - EDGE;
      const opensUp = height > below && above > below;
      const room = Math.max(opensUp ? above : below, 120);
      const shown = Math.min(height, room);
      const right = document.documentElement.clientWidth - EDGE - width;
      element.style.left = `${Math.max(EDGE, Math.min(anchor.left, right))}px`;
      element.style.top = `${opensUp ? anchor.top - GAP - shown : anchor.bottom + GAP}px`;
      element.style.maxHeight = `${room}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    viewport.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      viewport.removeEventListener('resize', place);
    };
  });

  return ref;
}
