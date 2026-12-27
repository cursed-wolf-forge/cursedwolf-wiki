import { diffArrays } from 'diff';
import { parseWikiMarkdown, splitBlocks } from './split-blocks.ts';
import { required } from './required.ts';

/**
 * Finds blocks that say the same as before in different Markdown. An edit
 * changes what a block says, so these were rewritten without being asked. A
 * block beside an edited one is left out, because Markdown can need it to
 * change: two lists that come to touch must have different markers.
 */
export function findUnintendedChanges(
  before: string,
  after: string,
): { before: string; after: string }[] {
  const old = readBlocks(before);
  const current = readBlocks(after);
  const pairs: { before: string; after: string; isBesideEdit: boolean }[] = [];
  let oldAt = 0;
  let currentAt = 0;
  let followsEdit = false;

  const runs = diffArrays(
    old.map(({ meaning }) => meaning),
    current.map(({ meaning }) => meaning),
  );
  for (const [index, { value, added, removed }] of runs.entries()) {
    if (added || removed) {
      if (removed) oldAt += value.length;
      if (added) currentAt += value.length;
      followsEdit = true;
      continue;
    }
    const precedesEdit = index < runs.length - 1;
    for (let at = 0; at < value.length; at++) {
      pairs.push({
        before: required(old[oldAt + at]).text,
        after: required(current[currentAt + at]).text,
        isBesideEdit: (at === 0 && followsEdit) || (at === value.length - 1 && precedesEdit),
      });
    }
    oldAt += value.length;
    currentAt += value.length;
    followsEdit = false;
  }
  return pairs
    .filter((pair) => pair.before !== pair.after && !pair.isBesideEdit)
    .map((pair) => ({ before: pair.before, after: pair.after }));
}

function readBlocks(markdown: string): { text: string; meaning: string }[] {
  const nodes = parseWikiMarkdown(markdown).children;
  return splitBlocks(markdown).map(({ text }, index) => ({
    text,
    meaning: JSON.stringify(nodes[index], (key, value: unknown) =>
      FORMATTING.has(key) ? undefined : value,
    ),
  }));
}

/** The parts of a parsed block that say how it was written. */
const FORMATTING = new Set(['position', 'spread', 'gap', 'before', 'after']);
