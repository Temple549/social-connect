import { getToken } from '@/lib/auth/session';
import type { Notifications } from '@/types/api';
import { endpoints, request } from './client';

export async function getNotifications(): Promise<Notifications> {
  return (await request(endpoints.getNotifications, { token: getToken() ?? undefined })).data;
}

/** `upTo` is the time of the newest line that was shown; anything later stays new. */
export async function markNotificationsSeen(upTo: string): Promise<Notifications> {
  return (await request(endpoints.markNotificationsSeen, { token: getToken() ?? undefined, body: { upTo } })).data;
}
