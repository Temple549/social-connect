import { useSyncExternalStore } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { readItem, writeItem } from './storage';

/** `system` follows the phone. */
export const APPEARANCES = ['system', 'light', 'dark'] as const;
export type AppearanceChoice = (typeof APPEARANCES)[number];

/** Kept on this phone, also after signing out. */
const KEY = 'social_connect_theme';

let choice: AppearanceChoice = 'system';
const listeners = new Set<() => void>();

function apply(next: AppearanceChoice): void {
  choice = next;
  // Also turns the system's own parts: date pickers, keyboards, alerts and the status bar.
  if (Platform.OS !== 'web') Appearance.setColorScheme(next === 'system' ? 'auto' : next);
  listeners.forEach((listener) => listener());
}

/** Run once, before the first screen is shown, so that it never flashes in the wrong colours. */
export async function loadAppearance(): Promise<void> {
  try {
    const stored = await readItem(KEY);
    const known = APPEARANCES.find((option) => option === stored);
    if (known && known !== choice) apply(known);
  } catch {
    // Unreadable storage: follow the phone.
  }
}

export function chooseAppearance(next: AppearanceChoice): void {
  apply(next);
  // If it cannot be stored, the choice lasts until the app is closed.
  writeItem(KEY, next).catch(() => {});
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getChoice = () => choice;

export function useAppearance(): { choice: AppearanceChoice; isDark: boolean } {
  const device = useColorScheme();
  const chosen = useSyncExternalStore(subscribe, getChoice, getChoice);
  return { choice: chosen, isDark: (chosen === 'system' ? device : chosen) === 'dark' };
}
