'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';

interface ThemeContextValue {
  isDarkMode: boolean;
  setIsDarkMode: Dispatch<SetStateAction<boolean>>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Midnight Neon Ink is the primary default aesthetic
  const [isDarkMode, setIsDarkMode] = useState(true);

  useEffect(() => {
    const storedTheme = window.localStorage.getItem('jotta-theme');
    if (storedTheme === 'midnight' || storedTheme === 'dark') {
      setIsDarkMode(true);
    } else if (storedTheme === 'daylight' || storedTheme === 'light') {
      setIsDarkMode(false);
    }
  }, []);

  useEffect(() => {
    const theme = isDarkMode ? 'midnight' : 'daylight';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';
    window.localStorage.setItem('jotta-theme', theme);
  }, [isDarkMode]);

  const value = useMemo(() => ({ isDarkMode, setIsDarkMode }), [isDarkMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useAppTheme must be used within ThemeProvider.');
  return theme;
}
