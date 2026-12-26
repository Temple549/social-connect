/**
 * Every colour the pages use, for light and for dark mode. Pages use the normal Tailwind classes;
 * tailwind.config.ts connects them to these values. The light ones are Tailwind's own.
 *
 * A class gets its value by what it colours, because a blue button and a blue link need
 * different blues on black. A class that is missing here fails tests/theme.test.tsx.
 */
type Values = Record<string, [light: string, dark: string]>;

export const BACKGROUNDS: Values = {
  /** Cards, windows and fields. White text stays white; only surfaces change. */
  white: ['#ffffff', '#161c27'],
  /** The page behind the cards. */
  'gray-50': ['#f9fafb', '#0c1017'],
  'gray-100': ['#f3f4f6', '#232b38'],
  'gray-200': ['#e5e7eb', '#303a49'],
  'gray-300': ['#d1d5db', '#414d5f'],
  'gray-900': ['#111827', '#05070b'],
  'blue-50': ['#eff6ff', '#14233d'],
  'blue-100': ['#dbeafe', '#1b3358'],
  'green-50': ['#f0fdf4', '#10281b'],
  'green-100': ['#dcfce7', '#163a26'],
  'yellow-50': ['#fefce8', '#2b2410'],
  'yellow-100': ['#fef9c3', '#403510'],
  'red-50': ['#fef2f2', '#2f171b'],
  'red-100': ['#fee2e2', '#481f25'],
  'indigo-100': ['#e0e7ff', '#282c57'],
};

export const TEXTS: Values = {
  'gray-300': ['#d1d5db', '#d1d5db'],
  'gray-400': ['#9ca3af', '#8b97a8'],
  'gray-500': ['#6b7280', '#99a5b5'],
  'gray-600': ['#4b5563', '#b1bbc8'],
  'gray-700': ['#374151', '#cdd5df'],
  'gray-800': ['#1f2937', '#e2e7ed'],
  'gray-900': ['#111827', '#f1f4f8'],
  'blue-500': ['#3b82f6', '#93c5fd'],
  'blue-600': ['#2563eb', '#76acfb'],
  'blue-700': ['#1d4ed8', '#93c5fd'],
  'blue-800': ['#1e40af', '#bfdbfe'],
  'green-700': ['#15803d', '#5fdc8c'],
  'green-800': ['#166534', '#a5efc0'],
  'yellow-800': ['#854d0e', '#f7d774'],
  'yellow-900': ['#713f12', '#fbe8a6'],
  'red-400': ['#f87171', '#f87171'],
  'red-500': ['#ef4444', '#fb8585'],
  'red-600': ['#dc2626', '#fb8585'],
  'red-700': ['#b91c1c', '#fca5a5'],
  'red-800': ['#991b1b', '#fecaca'],
  'red-900': ['#7f1d1d', '#fee2e2'],
  'pink-600': ['#db2777', '#f58cc4'],
  'indigo-800': ['#3730a3', '#c7d2fe'],
};

export const BORDERS: Values = {
  'gray-100': ['#f3f4f6', '#232b38'],
  'gray-200': ['#e5e7eb', '#303a49'],
  'gray-300': ['#d1d5db', '#47546a'],
  'gray-400': ['#9ca3af', '#66748a'],
  'blue-200': ['#bfdbfe', '#264a80'],
  'green-200': ['#bbf7d0', '#23583a'],
  'yellow-200': ['#fef08a', '#64530f'],
  'red-200': ['#fecaca', '#6d2c34'],
};

/** Strong enough for both modes, so they have one value. With a white text or symbol on them, or as a line. */
export const SAME_IN_BOTH = {
  background: ['black', 'blue-500', 'blue-600', 'blue-700', 'green-500', 'pink-500', 'yellow-500', 'red-600', 'red-700'],
  text: ['white'],
  border: ['transparent', 'blue-400', 'blue-500', 'blue-600', 'pink-500', 'red-500'],
} as const;

/**
 * The colours of the start page, the same in both modes. They are those of the mobile app before
 * signing in (`mobile/src/components/auth/look.ts`). Pairs are gradients.
 */
export const BRAND = {
  navy: '#0a1160',
  deep: '#1c2692',
  indigo: '#3d48de',
  /** Text on navy. */
  mist: '#d5dbff',
  /** Buttons on navy. `white` turns dark in dark mode; this does not. */
  paper: '#ffffff',
  sky: ['#5b86ff', '#72d8ff'],
  lilac: ['#6f8bff', '#b78cff'],
  pink: ['#c07bf2', '#f093f0'],
} as const;

/** The default of a page without any class, such as the loading page. */
export const PAGE: Values = { background: ['#ffffff', '#0c1017'], foreground: ['#171717', '#f1f4f8'] };

const channels = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(' ');

/** The CSS variables of one mode, such as `--text-gray-900: 17 24 39`. */
export function variablesOf(mode: 'light' | 'dark'): Record<string, string> {
  const groups: Array<[string, Values]> = [['bg', BACKGROUNDS], ['text', TEXTS], ['border', BORDERS], ['page', PAGE]];
  return Object.fromEntries(
    groups.flatMap(([kind, values]) =>
      Object.entries(values).map(([name, [light, dark]]) => [`--${kind}-${name}`, channels(mode === 'light' ? light : dark)])
    )
  );
}

/** What Tailwind needs to know: `{ gray: { 900: 'rgb(var(--text-gray-900) / <alpha-value>)' } }`. */
export function classesOf(kind: 'bg' | 'text' | 'border', values: Values): Record<string, string | Record<string, string>> {
  const classes: Record<string, string | Record<string, string>> = {};
  for (const name of Object.keys(values)) {
    const value = `rgb(var(--${kind}-${name}) / <alpha-value>)`;
    const [color, step] = name.split('-');
    if (!step) classes[color] = value;
    else classes[color] = { ...(classes[color] as Record<string, string> | undefined), [step]: value };
  }
  return classes;
}
