'use client';

import { useEffect, useId } from 'react';
import { useTheme } from '@/lib/hooks/useTheme';
import { followTheme, setTheme, THEMES, type Theme } from '@/lib/theme';

/** Keeps the whole app in the chosen mode. Used once, around all pages. */
export function ThemeKeeper() {
  useEffect(followTheme, []);
  return null;
}

const LABELS: Record<Theme, string> = { system: 'Same as this device', light: 'Light', dark: 'Dark' };

export function ThemeChoice() {
  const { theme } = useTheme();
  const name = useId();
  return (
    <fieldset>
      <legend className="text-sm text-gray-600">Applies to this browser at once.</legend>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
        {THEMES.map((option) => (
          <label key={option} className="flex cursor-pointer items-center gap-2 text-sm text-gray-900">
            <input
              type="radio"
              name={name}
              checked={theme === option}
              onChange={() => setTheme(option)}
              className="h-4 w-4 accent-blue-600"
            />
            {LABELS[option]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Switches between light and dark. "Same as this device" is in the settings. */
export function ThemeButton() {
  const { isDark } = useTheme();
  const next = isDark ? 'light' : 'dark';
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => setTheme(next)}
      className="hidden flex-shrink-0 rounded p-1 text-gray-500 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:block"
    >
      <svg aria-hidden className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
        {isDark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path strokeLinecap="round" d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
          </>
        ) : (
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />
        )}
      </svg>
    </button>
  );
}
