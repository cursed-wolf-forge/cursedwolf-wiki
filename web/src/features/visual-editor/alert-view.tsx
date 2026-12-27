import type { Node } from '@milkdown/kit/prose/model';
import type { EditorView, NodeViewConstructor } from '@milkdown/kit/prose/view';
import { ChevronDown, Undo2 } from 'lucide-react';
import { Menu, MenuItem, MenuSeparator } from '#ui/menu.tsx';
import type { AlertKind } from '../markdown/alerts.ts';
import type { Portals } from './portals.ts';
import { ALERT_KINDS } from '../markdown/alerts.ts';
import readStyles from '../markdown/alert.module.css';
import { ALERT_LOOKS } from '../markdown/alert-looks.ts';
import styles from './visual-editor.module.css';
import { required } from './required.ts';

/** An alert whose label is a menu that changes its type. */
export function createAlertView(portals: Portals): NodeViewConstructor {
  return (initial, view, getPos) => {
    let node = initial;
    const dom = document.createElement('div');
    const header = document.createElement('div');
    header.contentEditable = 'false';
    const contentDOM = document.createElement('div');
    dom.append(header, contentDOM);

    const draw = () => {
      const kind = node.attrs.kind as AlertKind;
      dom.className = `${readStyles.alert} ${readStyles[kind] ?? ''} ${styles.alert}`;
      dom.setAttribute('role', 'group');
      dom.setAttribute('aria-label', `${ALERT_LOOKS[kind].label} alert`);
      return (
        <AlertHeader
          kind={kind}
          onChange={(next) => {
            view.dispatch(view.state.tr.setNodeAttribute(required(getPos()), 'kind', next));
            view.focus();
          }}
          onRemove={() => unwrap(view, node, required(getPos()))}
        />
      );
    };
    const portal = portals.mount(header, draw());

    return {
      dom,
      contentDOM,
      update: (next) => {
        if (next.type !== node.type) return false;
        const changed = next.attrs.kind !== node.attrs.kind;
        node = next;
        if (changed) portal.update(draw());
        return true;
      },
      stopEvent: (event) => header.contains(event.target as HTMLElement),
      ignoreMutation: (mutation) => !contentDOM.contains(mutation.target),
      destroy: portal.unmount,
    };
  };
}

type HeaderProps = {
  kind: AlertKind;
  onChange: (kind: AlertKind) => void;
  onRemove: () => void;
};

function AlertHeader({ kind, onChange, onRemove }: HeaderProps) {
  const { label, Icon } = ALERT_LOOKS[kind];
  return (
    <Menu
      label="Alert type"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className={`${readStyles.label} ${styles.alertLabel}`}
          title="Change alert type"
          aria-label={`${label} alert, change type`}
        >
          <Icon size={16} aria-hidden />
          {label}
          <ChevronDown size={14} aria-hidden />
        </button>
      )}
    >
      {ALERT_KINDS.map((option) => {
        const look = ALERT_LOOKS[option];
        return (
          <MenuItem
            key={option}
            icon={<look.Icon size={16} />}
            checked={option === kind}
            onSelect={() => onChange(option)}
          >
            {look.label}
          </MenuItem>
        );
      })}
      <MenuSeparator />
      <MenuItem icon={<Undo2 size={16} />} onSelect={onRemove}>
        Turn into plain text
      </MenuItem>
    </Menu>
  );
}

function unwrap(view: EditorView, node: Node, pos: number): void {
  view.dispatch(view.state.tr.replaceWith(pos, pos + node.nodeSize, node.content));
  view.focus();
}
