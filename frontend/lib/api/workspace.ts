import { getToken } from '@/lib/auth/session';
import type { Workspace } from '@/types/api';
import { endpoints, request } from './client';

export async function getWorkspace(): Promise<Workspace> {
  return (await request(endpoints.getWorkspace, { token: getToken() ?? undefined })).data;
}

export async function updateWorkspace(body: { timeZone: string }): Promise<Workspace> {
  return (await request(endpoints.updateWorkspace, { token: getToken() ?? undefined, body })).data;
}
