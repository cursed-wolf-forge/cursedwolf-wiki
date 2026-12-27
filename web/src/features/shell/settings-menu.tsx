import { Check, Keyboard, Settings } from 'lucide-react';
import { IconButton } from '#ui/button.tsx';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '#ui/menu.tsx';
import { useTheme } from '../theme/use-theme.ts';
import { useShell } from './shell-context.ts';

export function SettingsMenu() {
  const { openDialog } = useShell();
  const [theme, setTheme] = useTheme();
  return (
    <Menu
      label="Settings"
      trigger={(props) => (
        <IconButton {...props} label="Settings">
          <Settings size={18} aria-hidden />
        </IconButton>
      )}
    >
      <MenuLabel>Theme</MenuLabel>
      {(['system', 'light', 'dark'] as const).map((option) => (
        <MenuItem
          key={option}
          checked={option === theme}
          icon={option === theme && <Check size={16} />}
          onSelect={() => setTheme(option)}
        >
          {{ system: 'Match system', light: 'Light', dark: 'Dark' }[option]}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem
        icon={<Keyboard size={16} />}
        shortcut="?"
        onSelect={() => openDialog({ kind: 'shortcuts' })}
      >
        Keyboard shortcuts
      </MenuItem>
    </Menu>
  );
}
