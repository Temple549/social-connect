import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';
import { BACKGROUNDS, BORDERS, BRAND, classesOf, TEXTS, variablesOf } from './theme/colors';

const config: Config = {
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './features/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: { brand: { navy: BRAND.navy, mist: BRAND.mist, paper: BRAND.paper } },
      // Set by the start page
      fontFamily: { display: ['var(--font-outfit)', 'sans-serif'] },
      // The values are in theme/colors.ts
      backgroundColor: classesOf('bg', BACKGROUNDS),
      textColor: classesOf('text', TEXTS),
      // DEFAULT: a border without a colour class
      borderColor: { ...classesOf('border', BORDERS), DEFAULT: 'rgb(var(--border-gray-200))' },
      // The gap between a focused button and its ring
      ringOffsetColor: { DEFAULT: 'rgb(var(--bg-white))' },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': { colorScheme: 'light', ...variablesOf('light') },
        // Also scroll bars, and the browser's own date and time pickers
        ':root.dark': { colorScheme: 'dark', ...variablesOf('dark') },
      });
    }),
  ],
};
export default config;
