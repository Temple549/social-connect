import type { ContentStatus, Media, Platform, SocialAccount } from './contracts';

/** Mirrors the backend's media rules so people find out before publishing, not after. */
export function mediaBlocker(
  platform: Platform,
  caption: string | null,
  media: Pick<Media, 'type' | 'mimeType'>[]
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

/** Unknown permissions are allowed: accounts connected before they were recorded still work. */
export function permissionBlocker(account: Pick<SocialAccount, 'capabilities'>): string | null {
  return account.capabilities?.publish === false
    ? 'Not allowed to publish. Reconnect this account.'
    : null;
}

/** What the backend lets a person do with a post in each state. */
export function actionsFor(status: ContentStatus) {
  const isEditable = status === 'draft' || status === 'failed';
  return {
    canEdit: isEditable,
    canSchedule: isEditable || status === 'scheduled',
    canCancel: status === 'scheduled' || status === 'queued',
    canDelete: isEditable || status === 'scheduled',
  };
}
