import { getToken } from '@/lib/auth/session';
import type { Dashboard } from '@/types/api';
import { endpoints, request } from './client';

export async function getDashboard(): Promise<Dashboard> {
  return (await request(endpoints.getDashboard, { token: getToken() ?? undefined })).data;
}
