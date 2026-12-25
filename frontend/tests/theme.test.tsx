import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import colors from 'tailwindcss/colors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeButton, ThemeChoice, ThemeKeeper } from '@/components/features/ThemeChoice';
import { getTheme, setTheme, THEME_SCRIPT } from '@/lib/theme';
import { BACKGROUNDS, BORDERS, SAME_IN_BOTH, TEXTS, variablesOf } from '@/theme/colors';

const KEY = 'social_connect_theme';
let deviceIsDark = false;
let deviceListeners: Array<() => void> = [];
const changeDevice = (dark: boolean) => act(() => { deviceIsDark = dark; deviceListeners.forEach((listener) => listener()); });
const isDark = () => document.documentElement.classList.contains('dark');

beforeEach(() => {
  deviceIsDark = false;
  deviceListeners = [];
  localStorage.clear();
  document.documentElement.className = '';
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query === '(prefers-color-scheme: dark)' && deviceIsDark; },
    addEventListener: (_: string, listener: () => void) => { deviceListeners.push(listener); },
    removeEventListener: (_: string, listener: () => void) => { deviceListeners = deviceListeners.filter((known) => known !== listener); },
  }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setTheme('system'); });

const show = () => render(<><ThemeKeeper /><ThemeButton /><ThemeChoice /></>);
const chosen = () => screen.getAllByRole<HTMLInputElement>('radio').filter(({ checked }) => checked).map((radio) => radio.closest('label')!.textContent);

describe('Choosing light or dark', () => {
  it('follows the device until something is chosen, also while the page is open', async () => {
    deviceIsDark = true;
    show();
    expect([isDark(), chosen()]).toEqual([true, ['Same as this device']]);
    changeDevice(false);
    expect(isDark()).toBe(false);

    await userEvent.click(screen.getByLabelText('Dark'));
    expect([isDark(), chosen(), localStorage.getItem(KEY)]).toEqual([true, ['Dark'], 'dark']);
    changeDevice(true);
    await userEvent.click(screen.getByLabelText('Light'));
    expect([isDark(), localStorage.getItem(KEY)]).toEqual([false, 'light']);
    await userEvent.click(screen.getByLabelText('Same as this device'));
    expect(isDark()).toBe(true);
  });

  it('switches with one press, and the button says to what', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect([isDark(), chosen()]).toEqual([true, ['Dark']]);
    await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect([isDark(), chosen()]).toEqual([false, ['Light']]);
  });

  it('reaches the other tabs, and is not disturbed by other stored things', () => {
    show();
    localStorage.setItem(KEY, 'dark');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'something else' })); });
    expect(isDark()).toBe(false);
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })); });
    expect([isDark(), chosen()]).toEqual([true, ['Dark']]);
    localStorage.clear();
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: null })); });
    expect([isDark(), chosen()]).toEqual([false, ['Same as this device']]);
  });

  it('stops listening when it is no longer shown', () => {
    const { unmount } = show();
    unmount();
    expect(deviceListeners).toEqual([]);
  });

  it('works without storage, as long as the page is open', async () => {
    const refuse = () => { throw new DOMException('denied', 'SecurityError'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
    deviceIsDark = true;
    show();
    expect(isDark()).toBe(true);
    await userEvent.click(screen.getByLabelText('Light'));
    expect([isDark(), chosen()]).toEqual([false, ['Light']]);
  });
});

describe('Before the page is drawn', () => {
  // The script and the app must always agree, or the page would flash
  it.each([
    [null, false], [null, true], ['system', true], ['light', true], ['dark', false], ['purple', true], ['', false],
  ] as const)('stored %s on a device that is dark: %s', (stored, device) => {
    deviceIsDark = device;
    if (stored !== null) localStorage.setItem(KEY, stored);
    new Function(THEME_SCRIPT)();
    const early = isDark();
    expect(early).toBe(stored === 'dark' || (stored !== 'light' && device));
    render(<ThemeKeeper />);
    expect(isDark()).toBe(early);
    expect(['system', 'light', 'dark']).toContain(getTheme());
  });

  it('does not fail without storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    deviceIsDark = true;
    new Function(THEME_SCRIPT)();
    expect(isDark()).toBe(true);
  });
});

describe('The colours', () => {
  const valuesOf = { bg: BACKGROUNDS, text: TEXTS, border: BORDERS, divide: BORDERS };
  const same = { bg: SAME_IN_BOTH.background, text: SAME_IN_BOTH.text, border: SAME_IN_BOTH.border, divide: SAME_IN_BOTH.border };

  it('are known for every class in use', () => {
    const files = ['app', 'components'].flatMap((folder) =>
      readdirSync(path.resolve(folder), { recursive: true, encoding: 'utf8' }).filter((file) => /\.(tsx|css)$/.test(file)).map((file) => path.resolve(folder, file))
    );
    expect(files.length).toBeGreaterThan(50);
    const names = 'white|black|transparent|(?:slate|gray|zinc|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d+';
    const unknown = files.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(new RegExp(`\\b(bg|text|border|divide)-(?:[xytrbl]-)?(${names})\\b`, 'g'))]
        .filter(([, kind, name]) => !(name in valuesOf[kind as 'bg']) && !(same[kind as 'bg'] as readonly string[]).includes(name))
        .map(([found]) => `${found} in ${path.basename(file)}`)
    );
    expect(unknown, 'add it to theme/colors.ts').toEqual([]);
  });

  it('of light mode are exactly the ones from before', () => {
    const original = (name: string) => {
      const [color, step] = name.split('-');
      const found = (colors as unknown as Record<string, string | Record<string, string>>)[color];
      return typeof found === 'string' ? found : found[step];
    };
    const full = (hex: string) => (hex.length === 4 ? `#${[...hex.slice(1)].map((digit) => digit + digit).join('')}` : hex);
    for (const values of [BACKGROUNDS, TEXTS, BORDERS]) {
      for (const [name, [light]] of Object.entries(values)) expect([name, light]).toEqual([name, full(original(name))]);
    }
    expect(variablesOf('light')['--text-gray-900']).toBe('17 24 39');
    expect(variablesOf('dark')['--bg-white']).not.toBe(variablesOf('light')['--bg-white']);
  });

  const brightness = (hex: string) => {
    const [red, green, blue] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const contrast = (one: string, two: string) => {
    const [dim, bright] = [brightness(one), brightness(two)].sort((a, b) => a - b);
    return (bright + 0.05) / (dim + 0.05);
  };

  it('can be read in both modes', () => {
    const surfaces = ['white', 'gray-50'];
    const plain = ['gray-500', 'gray-600', 'gray-700', 'gray-800', 'gray-900', 'blue-600', 'blue-700', 'green-700', 'yellow-800', 'red-600', 'red-700', 'pink-600'];
    const pairs = [
      ...surfaces.flatMap((surface) => plain.map((text) => [text, surface])),
      ...['blue', 'green', 'yellow', 'red'].flatMap((color) => [[`${color}-800`, `${color}-50`], [`${color}-800`, `${color}-100`]]),
      ['gray-900', 'gray-200'], ['gray-900', 'gray-300'], ['gray-800', 'gray-100'], ['gray-700', 'gray-100'], ['gray-900', 'blue-50'], ['blue-700', 'blue-50'],
      ['blue-600', 'blue-50'], ['yellow-900', 'yellow-50'], ['red-700', 'red-50'], ['red-900', 'red-50'], ['green-700', 'green-50'], ['indigo-800', 'indigo-100'], ['gray-600', 'gray-100'], ['gray-600', 'blue-50'],
    ];
    const poor = pairs.flatMap(([text, surface]) => {
      const [light, dark] = [0, 1].map((mode) => contrast(TEXTS[text][mode], BACKGROUNDS[surface][mode]));
      return dark >= Math.min(4.5, light) ? [] : [`${text} on ${surface}: ${dark.toFixed(2)}`];
    });
    expect(poor).toEqual([]);
  });
});
