import type { Calendar, Content, Pagination, Publication, ScheduleTarget } from '@/types/api';
import { getToken } from '../auth/session';
import { endpoints, request } from './client';

export type { ScheduleTarget };

function requireToken(): string {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');
  return token;
}

export async function listContent(
  query: { page?: number; limit?: number; status?: Content['status'] } = {}
): Promise<{ data: Content[]; pagination: Pagination }> {
  return request(endpoints.listContent, { token: requireToken(), query });
}

export async function getContent(id: string): Promise<Content> {
  return (await request(endpoints.getContent, { token: requireToken(), params: { id } })).data;
}

export async function createContent(body: { caption?: string }): Promise<Content> {
  return (await request(endpoints.createContent, { token: requireToken(), body })).data;
}

/** An empty caption clears it. */
export async function updateContent(id: string, body: { caption?: string }): Promise<Content> {
  return (await request(endpoints.updateContent, { token: requireToken(), params: { id }, body })).data;
}

/** `scheduledAt: 'now'` publishes as soon as possible, using the server's clock. */
export async function scheduleContent(
  id: string,
  body: { scheduledAt: string; targets: ScheduleTarget[] },
  token: string
): Promise<Content> {
  return (await request(endpoints.scheduleContent, { token, params: { id }, body })).data;
}

/**
 * Move a waiting post, keeping its accounts. `expectedAt` is the time that was on screen; if the
 * post changed since, nothing happens and this fails with 409.
 */
export async function moveContent(
  id: string,
  body: { scheduledAt: string; expectedAt: string }
): Promise<Content> {
  return (await request(endpoints.moveContent, { token: requireToken(), params: { id }, body })).data;
}

/** Posts due from `from` up to, but not including, `to`. */
export async function getCalendar(from: Date, to: Date): Promise<Calendar> {
  const query = { from: from.toISOString(), to: to.toISOString() };
  return (await request(endpoints.getCalendar, { token: requireToken(), query })).data;
}

/** Cancel what has not been sent. The post becomes a draft unless part of it is already out. */
export async function unscheduleContent(id: string): Promise<Content> {
  return (await request(endpoints.unscheduleContent, { token: requireToken(), params: { id } })).data;
}

export async function deleteContent(id: string): Promise<void> {
  await request(endpoints.deleteContent, { token: requireToken(), params: { id } });
}

/** Tell the server what the user saw on the platform. */
export async function resolvePublication(
  id: string,
  outcome: 'published' | 'not_published'
): Promise<Publication> {
  return (
    await request(endpoints.resolvePublication, { token: requireToken(), params: { id }, body: { outcome } })
  ).data;
}

export async function getContentPublications(
  contentId: string,
  token: string
): Promise<Publication[]> {
  return (await request(endpoints.listPublications, { token, params: { contentId } })).data;
}
