import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { AppSettings, ColorThemeKey, FontScaleKey, ThemeMode } from '../types/taminnet';

const STORAGE_KEY = 'taminnet_app_settings_v5';

export const COLOR_THEMES: Array<{
  key: ColorThemeKey;
  label: string;
  primary: string;
  secondary: string;
}> = [
  { key: 'TAMIN_BLUE', label: 'آبی تأمین', primary: '#0B4A82', secondary: '#0D8A96' },
  { key: 'EMERALD_GREEN', label: 'سبز زمردی', primary: '#0F624D', secondary: '#168A6A' },
  { key: 'ROYAL_INDIGO', label: 'نیلی مدرن', primary: '#314497', secondary: '#4F5BD5' },
  { key: 'WARM_AMBER', label: 'کهربایی گرم', primary: '#93500B', secondary: '#B86B11' },
  { key: 'GRAPHITE_SLATE', label: 'خاکستری گرافیتی', primary: '#2B3A4D', secondary: '#3B6E8C' },
];

export const FONT_SCALES: Array<{ key: FontScaleKey; label: string; factor: number }> = [
  { key: 'SMALL', label: 'کوچک', factor: 0.9 },
  { key: 'STANDARD', label: 'استاندارد', factor: 1.0 },
  { key: 'LARGE', label: 'بزرگ', factor: 1.12 },
  { key: 'EXTRA_LARGE', label: 'خیلی بزرگ', factor: 1.24 },
];

const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'LIGHT',
  colorTheme: 'TAMIN_BLUE',
  fontScale: 'STANDARD',
};

interface ThemeContextValue {
  settings: AppSettings;
  isDark: boolean;
  setThemeMode: (mode: ThemeMode) => void;
  setColorTheme: (theme: ColorThemeKey) => void;
  setFontScale: (scale: FontScaleKey) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function normalizeSettings(parsed: Partial<AppSettings> | null | undefined): AppSettings {
  if (!parsed) return DEFAULT_SETTINGS;
  return {
    themeMode: parsed.themeMode === 'DARK' || parsed.themeMode === 'SYSTEM' ? parsed.themeMode : 'LIGHT',
    colorTheme: COLOR_THEMES.some((t) => t.key === parsed.colorTheme)
      ? (parsed.colorTheme as ColorThemeKey)
      : 'TAMIN_BLUE',
    fontScale: FONT_SCALES.some((f) => f.key === parsed.fontScale)
      ? (parsed.fontScale as FontScaleKey)
      : 'STANDARD',
  };
}

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return normalizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const userModifiedRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Hydrate persisted appearance settings from SQLite on app launch (survives Electron ephemeral ports)
  useEffect(() => {
    let active = true;
    api
      .getUiSettings()
      .then((serverSettings) => {
        if (!active || userModifiedRef.current) return;
        const normalized = normalizeSettings(serverSettings);
        setSettings(normalized);
      })
      .catch(() => {
        // Fallback silently to local cache / defaults if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const isDark = settings.themeMode === 'DARK' || (settings.themeMode === 'SYSTEM' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.setAttribute('data-theme', settings.colorTheme);
    const scaleObj = FONT_SCALES.find((f) => f.key === settings.fontScale) || FONT_SCALES[1];
    root.style.setProperty('--font-scale', String(scaleObj.factor));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings, isDark]);

  const setThemeMode = (themeMode: ThemeMode) => {
    userModifiedRef.current = true;
    setSettings((s) => ({ ...s, themeMode }));
    api.updateUiSettings({ themeMode }).catch(() => {});
  };

  const setColorTheme = (colorTheme: ColorThemeKey) => {
    userModifiedRef.current = true;
    setSettings((s) => ({ ...s, colorTheme }));
    api.updateUiSettings({ colorTheme }).catch(() => {});
  };

  const setFontScale = (fontScale: FontScaleKey) => {
    userModifiedRef.current = true;
    setSettings((s) => ({ ...s, fontScale }));
    api.updateUiSettings({ fontScale }).catch(() => {});
  };

  return (
    <ThemeContext.Provider value={{ settings, isDark, setThemeMode, setColorTheme, setFontScale }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
