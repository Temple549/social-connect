import { useColorScheme } from 'react-native';

const light = {
  dark: false,
  bg: '#F5F6F8',
  surface: '#FFFFFF',
  sunken: '#E9ECF0',
  border: '#DFE3E8',
  text: '#111827',
  muted: '#576070',
  primary: '#2563EB',
  onPrimary: '#FFFFFF',
  accent: '#1D4ED8',
  accentBg: '#E3ECFF',
  success: '#166534',
  successBg: '#DCFCE7',
  warning: '#854D0E',
  warningBg: '#FEF3C7',
  danger: '#B42318',
  dangerBg: '#FEE4E2',
};

export type Theme = typeof light;

const dark: Theme = {
  dark: true,
  bg: '#0E1116',
  surface: '#181C23',
  sunken: '#252B35',
  border: '#2D3440',
  text: '#F1F3F6',
  muted: '#A3ADBA',
  primary: '#2563EB',
  onPrimary: '#FFFFFF',
  accent: '#8AB4FF',
  accentBg: '#1B2D52',
  success: '#86EFAC',
  successBg: '#143222',
  warning: '#FCD34D',
  warningBg: '#3A2C0B',
  danger: '#FCA5A5',
  dangerBg: '#451A1A',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
