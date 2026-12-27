import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Menu, MenuItem } from './menu.tsx';

test('opening a menu focuses its first item, and the arrow keys move from there', () => {
  render(
    <Menu label="Actions" trigger={(props) => <button {...props}>Open</button>}>
      <MenuItem onSelect={() => {}}>Rename</MenuItem>
      <MenuItem onSelect={() => {}}>Move</MenuItem>
      <MenuItem onSelect={() => {}}>Delete</MenuItem>
    </Menu>,
  );
  const menu = screen.getByRole('menu', { hidden: true });
  act(() => {
    menu.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
  });

  expect(screen.getByText('Rename').closest('button')).toHaveFocus();
  fireEvent.keyDown(menu, { key: 'ArrowDown' });
  expect(screen.getByText('Move').closest('button')).toHaveFocus();
  fireEvent.keyDown(menu, { key: 'End' });
  expect(screen.getByText('Delete').closest('button')).toHaveFocus();
});
