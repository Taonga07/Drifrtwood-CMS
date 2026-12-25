import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserSettings, ThemeMode, EditorLayoutPreset, EditorFontFamily, EditorFontSize, EditorLineHeight, ShortcodeBlockStyle, EditorWidth } from '../types';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  themeMode: 'light',
  accentColor: 'blue',
  editorLayout: 'notion',
  editorWidth: 'standard',
  fontFamily: 'sans',
  fontSize: 'md',
  lineHeight: 'relaxed',
  shortcodeBlockStyle: 'notion',
  showReadingStats: true,
  spellCheck: true,
  highlightActiveLine: true
};

const STORAGE_KEY = 'hugo_cms_user_settings_v1';

interface UserSettingsContextType {
  settings: UserSettings;
  isDark: boolean;
  updateSettings: (partial: Partial<UserSettings>) => void;
  resetSettings: () => void;
  applyNotionPreset: () => void;
  applyClassicPreset: () => void;
  applyRawPreset: () => void;
  toggleThemeMode: () => void;
}

const UserSettingsContext = createContext<UserSettingsContextType | undefined>(undefined);

export const UserSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<UserSettings>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        return { ...DEFAULT_USER_SETTINGS, ...JSON.parse(stored) };
      }
    } catch (e) {
      console.error('Failed to load user settings from localStorage', e);
    }
    return DEFAULT_USER_SETTINGS;
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Observe system dark mode
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  const isDark = settings.themeMode === 'dark' || (settings.themeMode === 'system' && systemDark);

  // Sync dark class on document root
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
  }, [isDark]);

  // Save to localStorage on change
  const updateSettings = (partial: Partial<UserSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...partial };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch (e) {
        console.error('Failed to save user settings', e);
      }
      return next;
    });
  };

  const resetSettings = () => {
    setSettings(DEFAULT_USER_SETTINGS);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_USER_SETTINGS));
    } catch (e) {
      console.error('Failed to reset user settings', e);
    }
  };

  const applyNotionPreset = () => {
    updateSettings({
      editorLayout: 'notion',
      editorWidth: 'standard',
      fontFamily: 'sans',
      fontSize: 'md',
      lineHeight: 'relaxed',
      shortcodeBlockStyle: 'notion',
      showReadingStats: true
    });
  };

  const applyClassicPreset = () => {
    updateSettings({
      editorLayout: 'classic',
      editorWidth: 'full',
      fontFamily: 'sans',
      fontSize: 'sm',
      lineHeight: 'normal',
      shortcodeBlockStyle: 'tinted',
      showReadingStats: true
    });
  };

  const applyRawPreset = () => {
    updateSettings({
      editorLayout: 'raw'
    });
  };

  const toggleThemeMode = () => {
    updateSettings({
      themeMode: isDark ? 'light' : 'dark'
    });
  };

  return (
    <UserSettingsContext.Provider
      value={{
        settings,
        isDark,
        updateSettings,
        resetSettings,
        applyNotionPreset,
        applyClassicPreset,
        applyRawPreset,
        toggleThemeMode
      }}
    >
      {children}
    </UserSettingsContext.Provider>
  );
};

export const useUserSettings = (): UserSettingsContextType => {
  const context = useContext(UserSettingsContext);
  if (!context) {
    throw new Error('useUserSettings must be used within a UserSettingsProvider');
  }
  return context;
};
