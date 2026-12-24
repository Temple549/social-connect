import type { ContentStatus, SocialAccount } from './contracts';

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

/** The shapes Instagram accepts; the contract's `checkPost` decides, this only makes them. */
const TALLEST = 4 / 5;
const WIDEST = 1.91;

/** The largest centred part of an image that Instagram accepts. */
export function cropForInstagram(size: { width: number; height: number }) {
  const width = Math.min(size.width, Math.floor(size.height * WIDEST));
  const height = Math.min(size.height, Math.floor(size.width / TALLEST));
  return {
    originX: Math.floor((size.width - width) / 2),
    originY: Math.floor((size.height - height) / 2),
    width,
    height,
  };
}
