import { useTheme } from '@/lib/theme';

/** The colours of the screens before signing in. */
export const art = {
  brand: '#4048DC',
  navy: '#0A1160',
  deep: '#1C2692',
  indigo: '#3D48DE',
  sky: ['#5B86FF', '#72D8FF'],
  lilac: ['#6F8BFF', '#B78CFF'],
  pink: ['#C07BF2', '#F093F0'],
  violet: ['#4650E2', '#5560F0'],
  button: ['#5F58F2', '#4048DC'],
} as const;

export const font = {
  light: 'Outfit_300Light',
  regular: 'Outfit_400Regular',
  medium: 'Outfit_500Medium',
} as const;

/** What lies on the sheet follows the light or dark setting. */
export function useAuthLook() {
  const t = useTheme();
  return { ...t, sheet: t.dark ? t.bg : '#FFFFFF', link: t.dark ? '#AEB2FF' : '#4338CA' };
}

/** How long one form takes to become another. */
export const SWITCH_MS = 700;
export const OPEN_MS = 1250;
