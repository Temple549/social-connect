import { useSyncExternalStore } from 'react';

/** `system` follows the device. */
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Kept in this browser. It says nothing about the login. */
const KEY = 'social_connect_theme';
const DEVICE = '(prefers-color-scheme: dark)';

/**
 * Runs in the page's head, before anything is drawn, so that a dark page never flashes white.
 * It must do the same as `apply` below.
 */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem('${KEY}')}catch(e){}document.documentElement.classList.toggle('dark',t==='dark'||(t!=='light'&&matchMedia('${DEVICE}').matches))})()`;

/** Used if the browser refuses storage. Then the choice lasts as long as the page. */
let unsaved: Theme | null = null;
const listeners = new Set<() => void>();

export function getTheme(): Theme {
  if (unsaved) return unsaved;
  try {
    const stored = localStorage.getItem(KEY);
    return THEMES.find((theme) => theme === stored) ?? 'system';
  } catch {
    return 'system';
  }
}

export function isDark(): boolean {
  const theme = getTheme();
  return theme === 'dark' || (theme === 'system' && !!window.matchMedia?.(DEVICE).matches);
}

function apply(): void {
  document.documentElement.classList.toggle('dark', isDark());
  listeners.forEach((listener) => listener());
}

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme);
    unsaved = null;
  } catch {
    unsaved = theme;
  }
  apply();
}

/** Follow the device and the other tabs while the page is open. Returns how to stop. */
export function followTheme(): () => void {
  const device = window.matchMedia?.(DEVICE);
  const onStorage = ({ key }: StorageEvent) => {
    // Without a key everything was cleared
    if (key === KEY || key === null) apply();
  };
  device?.addEventListener('change', apply);
  window.addEventListener('storage', onStorage);
  apply();
  return () => {
    device?.removeEventListener('change', apply);
    window.removeEventListener('storage', onStorage);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme(): { theme: Theme; isDark: boolean } {
  return {
    theme: useSyncExternalStore(subscribe, getTheme, () => 'system' as const),
    isDark: useSyncExternalStore(subscribe, isDark, () => false),
  };
}
