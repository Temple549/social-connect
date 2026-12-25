import { useSyncExternalStore } from 'react';
import { getTheme, isDark, onThemeChange, type Theme } from '@/lib/theme';

/** What was chosen, and whether the page is dark now. */
export function useTheme(): { theme: Theme; isDark: boolean } {
  return {
    theme: useSyncExternalStore(onThemeChange, getTheme, () => 'system' as const),
    isDark: useSyncExternalStore(onThemeChange, isDark, () => false),
  };
}
