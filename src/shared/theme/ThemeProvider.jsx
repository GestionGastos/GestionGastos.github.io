import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const ThemeContext = createContext(null);

function readTheme() {
  try {
    const stored = window.localStorage.getItem('theme');
    return stored === 'light' || stored === 'dark' ? stored : 'dark';
  } catch {
    return 'dark';
  }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    const syncTheme = () => setTheme(readTheme());
    window.addEventListener('lifesync:theme-updated', syncTheme);
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('theme', theme);
    } catch {
      // The theme still applies for this session if storage is unavailable.
    }
    return () => window.removeEventListener('lifesync:theme-updated', syncTheme);
  }, [theme]);

  const value = useMemo(() => ({
    theme,
    setTheme: (nextTheme) => setTheme(nextTheme === 'light' ? 'light' : 'dark'),
    toggleTheme: () => setTheme((current) => current === 'dark' ? 'light' : 'dark'),
  }), [theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }

  return context;
}
