import { POST_METRICS } from '@/lib/contracts';
import type { Platform } from '@/types/api';

const ICONS: Record<string, string> = {
  Views: '👁️',
  Viewers: '👥',
  Clicks: '🖱️',
  Reactions: '👍',
  Likes: '❤️',
  Comments: '💬',
  Shares: '🔄',
  Saves: '🔖',
  Interactions: '⚡',
};

export const PLATFORM_NAMES: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram' };
export const PLATFORM_ICONS: Record<Platform, string> = { facebook: '📘', instagram: '📷' };

/** Why a number can be missing, in Meta's terms. */
export const MISSING_DATA_REASON: Record<Platform, string> = {
  facebook: 'Facebook reports post insights only for Pages with at least 100 likes, and updates them about once a day.',
  instagram: 'Instagram can take up to 48 hours to report insights.',
};

/** Every metric shown for a platform, with its value or null when Meta did not report it. */
export function metricsOf(
  platform: Platform,
  readings: Array<{ platform: Platform; name: string; value: number }>
): Array<{ name: string; label: string; icon: string; value: number | null }> {
  return POST_METRICS[platform].map(({ name, label }) => ({
    name,
    label,
    icon: ICONS[label] ?? '📊',
    value: readings.find((reading) => reading.platform === platform && reading.name === name)?.value ?? null,
  }));
}
