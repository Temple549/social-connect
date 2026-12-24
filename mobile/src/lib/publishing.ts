import type { Media, Platform } from './types';

/** Mirrors the backend's V1 limits so people find out before publishing, not after. */
export function publishBlocker(
  platform: Platform,
  caption: string | undefined,
  media: Media[]
): string | null {
  if (platform === 'instagram') {
    return media.length === 1 && media[0].mimeType === 'image/jpeg'
      ? null
      : 'Instagram needs exactly one JPEG photo';
  }
  if (media.some((item) => item.type === 'video')) return "Video isn't supported yet";
  if (media.length > 1) return 'Facebook posts can have one photo';
  if (media.length === 0 && !caption?.trim()) return 'Add a caption or photo first';
  return null;
}

/** The server only accepts future times, and picks up due posts every 30 seconds. */
export const PUBLISH_NOW_DELAY_MS = 20_000;
