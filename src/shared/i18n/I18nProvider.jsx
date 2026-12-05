import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { defaultLocale, translations } from './translations.js';

const I18nContext = createContext(null);

function getNestedValue(source, path) {
  return path.split('.').reduce((current, key) => current?.[key], source);
}

function interpolate(value, values) {
  if (typeof value !== 'string') {
    return value;
  }

  return value.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? `{${key}}`);
}

function readableFallback(key) {
  const label = key.split('.').at(-1).replace(/([A-Z])/g, ' $1').replace(/[-_]/g, ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function I18nProvider({ children }) {
  const [locale, setLocale] = useState(() => localStorage.getItem('locale') ?? defaultLocale);

  useEffect(() => {
    const syncLocale = () => setLocale(localStorage.getItem('locale') ?? defaultLocale);
    window.addEventListener('lifesync:locale-updated', syncLocale);
    return () => window.removeEventListener('lifesync:locale-updated', syncLocale);
  }, []);

  const value = useMemo(() => {
    const t = (key, values = {}) => interpolate(
      getNestedValue(translations[locale], key) ?? getNestedValue(translations[defaultLocale], key) ?? readableFallback(key),
      values,
    );
    const changeLocale = (nextLocale) => {
      localStorage.setItem('locale', nextLocale);
      setLocale(nextLocale);
      document.documentElement.lang = nextLocale;
    };

    document.documentElement.lang = locale;

    return { locale, setLocale: changeLocale, t };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);

  if (!context) {
    throw new Error('useI18n must be used inside I18nProvider');
  }

  return context;
}
