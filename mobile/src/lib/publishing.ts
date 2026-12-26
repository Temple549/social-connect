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
