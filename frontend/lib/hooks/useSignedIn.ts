import { useSyncExternalStore } from 'react';
import { getUser, getWorkspace, onSessionChange } from '@/lib/auth/session';

const nobody = () => null;

/** The signed-in user and their workspace. A new name is shown everywhere at once. */
export function useSignedIn() {
  return {
    user: useSyncExternalStore(onSessionChange, getUser, nobody),
    workspace: useSyncExternalStore(onSessionChange, getWorkspace, nobody),
  };
}
