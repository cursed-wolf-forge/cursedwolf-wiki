import type { ResolvedPos } from '@milkdown/kit/prose/model';
import type { Command } from '@milkdown/kit/prose/state';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';

/** Swaps the list item or block at the cursor with the one before or after it. */
export function moveBlock(direction: -1 | 1): Command {
  return (state, dispatch) => {
    const { $from, from } = state.selection;
    const depth = state.selection instanceof NodeSelection ? $from.depth + 1 : movableDepth($from);
    const parent = $from.node(depth - 1);
    const index = $from.index(depth - 1);
    const other = index + direction;
    if (other < 0 || other >= parent.childCount) return false;
    if (parent.child(other).type.name === 'details_summary') return false;

    const node = parent.child(index);
    const sibling = parent.child(other);
    let start = $from.start(depth - 1);
    for (let at = 0; at < Math.min(index, other); at++) start += parent.child(at).nodeSize;
    const pair = direction < 0 ? [node, sibling] : [sibling, node];
    const tr = state.tr.replaceWith(start, start + node.nodeSize + sibling.nodeSize, pair);
    const at = from + direction * sibling.nodeSize;
    tr.setSelection(
      state.selection instanceof NodeSelection
        ? NodeSelection.create(tr.doc, at)
        : TextSelection.near(tr.doc.resolve(at)),
    );
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

function movableDepth($pos: ResolvedPos): number {
  for (let depth = $pos.depth; depth > 1; depth--) {
    const container = $pos.node(depth - 1).type.name;
    if ($pos.node(depth).type.name === 'list_item') return depth;
    if (container === 'alert' || container === 'details' || container === 'blockquote')
      return depth;
  }
  return 1;
}
