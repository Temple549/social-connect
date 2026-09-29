import { apiRequest } from './client';
import { getToken } from '../auth/session';
import { Content, Publication } from '@/types/api';

export async function listContent(): Promise<Content[]> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  return apiRequest<Content[]>('/content', {
    method: 'GET',
    token,
  });
}

export async function getContent(id: string): Promise<Content> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  return apiRequest<Content>(`/content/${id}`, {
    method: 'GET',
    token,
  });
}

export async function createContent(data: {
  caption?: string;
}): Promise<Content> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  return apiRequest<Content>('/content', {
    method: 'POST',
    body: JSON.stringify(data),
    token,
  });
}

export async function updateContent(
  id: string,
  data: { caption?: string }
): Promise<Content> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  return apiRequest<Content>(`/content/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
    token,
  });
}

export interface ScheduleTarget {
  platform: 'facebook' | 'instagram';
  socialAccountId: string;
}

export async function scheduleContent(
  id: string,
  data: {
    scheduledAt: string;
    targets: ScheduleTarget[];
  },
  token: string
): Promise<Content> {
  return apiRequest<Content>(`/content/${id}/schedule`, {
    method: 'PATCH',
    body: JSON.stringify(data),
    headers: {
      'Content-Type': 'application/json',
    },
    token,
  });
}

export async function getContentPublications(contentId: string, token: string): Promise<Publication[]> {
  return apiRequest<Publication[]>(`/content/${contentId}/publications`, {
    method: 'GET',
    token,
  });
}
