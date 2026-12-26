import { getToken, saveUser } from '@/lib/auth/session';
import type { ChangePasswordInput, UpdateAccountInput } from '@/lib/contracts';
import type { Account, User } from '@/types/api';
import { endpoints, request } from './client';

const token = () => getToken() ?? undefined;

export async function getAccount(): Promise<Account> {
  const { data } = await request(endpoints.getAccount, { token: token() });
  // The name may have been changed on another device
  saveUser(data.user);
  return data;
}

export async function updateAccount(body: UpdateAccountInput): Promise<User> {
  const { data } = await request(endpoints.updateAccount, { token: token(), body });
  saveUser(data);
  return data;
}

export async function changePassword(body: ChangePasswordInput): Promise<void> {
  await request(endpoints.changePassword, { token: token(), body });
}

export async function signOutOthers(): Promise<void> {
  await request(endpoints.signOutOthers, { token: token() });
}

export async function resendVerification(): Promise<void> {
  await request(endpoints.resendVerification, { token: token() });
}
