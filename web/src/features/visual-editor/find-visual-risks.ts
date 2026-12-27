import { visit } from 'unist-util-visit';
import { parseWikiMarkdown } from './split-blocks.ts';

/** What in a page the visual editor would damage, each as a noun phrase. Empty when it is safe. */
export function findVisualRisks(markdown: string): string[] {
  let hasDefinition = false;
  visit(parseWikiMarkdown(markdown), 'definition', () => {
    hasDefinition = true;
  });
  return hasDefinition ? ['links whose addresses are listed apart from the text'] : [];
}
