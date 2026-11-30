'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from './components/ui/dropdown-menu.tsx';
import { Button } from './button.tsx';

export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'audacity-theme';
const ThemeContext = createContext<{
  theme: ThemeChoice;
  setTheme: (theme: ThemeChoice) => void;
}>({ theme: 'system', setTheme: () => {} });

/** Light is the default; 'system' follows the operating system preference. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>('system');

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') setThemeState(saved);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next);
    localStorage.setItem(STORAGE_KEY, next);
  }, []);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

const choices: Array<{ value: ThemeChoice; label: string; Icon: typeof Sun }> = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

/** Appearance control. Standalone for public, and reused inside the wallet menu. */
export function AppearanceMenu() {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <Sun className="dark:hidden" /> <Moon className="hidden dark:block" />
        <span className="sr-only">Appearance</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Appearance</DropdownMenuLabel>
          {choices.map(({ value, label, Icon }) => (
            <DropdownMenuItem key={value} onClick={() => setTheme(value)}>
              <Icon /> {label}
              {theme === value && <Check className="ms-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Theme items for embedding in the wallet menu. */
export function AppearanceItems() {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenuGroup>
      {choices.map(({ value, label, Icon }) => (
        <DropdownMenuItem key={value} onClick={() => setTheme(value)}>
          <Icon /> {label}
          {theme === value && <Check className="ms-auto" />}
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );
}
