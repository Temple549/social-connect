import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import * as api from './api';
import { getTokens, setTokenListener, setTokens } from './client';
import type { LoginInput, RegisterInput, User, Workspace } from './contracts';
import type { MobileAuthResult, MobileTokens } from './contracts/mobile';
import { queryClient } from './query';
import { deleteItem, readItem, writeItem } from './storage';

const TOKENS_KEY = 'social_connect_tokens';
const PROFILE_KEY = 'social_connect_profile';

interface Profile {
  user: User;
  workspace: Workspace;
}

interface SessionValue {
  isLoading: boolean;
  profile: Profile | null;
  /** True until the welcome steps have been shown to someone who just registered. */
  needsOnboarding: boolean;
  finishOnboarding: () => void;
  signIn: (input: LoginInput) => Promise<void>;
  signUp: (input: RegisterInput) => Promise<void>;
  signOut: () => Promise<void>;
  /** Remember a changed workspace, for the next start and while offline. */
  saveWorkspace: (workspace: Workspace) => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

/** For screens that are only reachable when signed in. */
export function useProfile(): Profile | null {
  return useSession().profile;
}

async function readStoredSession(): Promise<{ tokens: MobileTokens; profile: Profile } | null> {
  try {
    const [tokens, profile] = await Promise.all([readItem(TOKENS_KEY), readItem(PROFILE_KEY)]);
    return tokens && profile ? { tokens: JSON.parse(tokens), profile: JSON.parse(profile) } : null;
  } catch {
    // Unreadable storage (for example after a device restore) means signing in again.
    return null;
  }
}

async function clearStoredSession(): Promise<void> {
  await Promise.all([deleteItem(TOKENS_KEY), deleteItem(PROFILE_KEY)]);
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [isLoading, setIsLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    setTokenListener(async (next) => {
      if (next) {
        await writeItem(TOKENS_KEY, JSON.stringify(next));
        return;
      }
      await clearStoredSession();
      setProfile(null);
      queryClient.clear();
    });

    readStoredSession().then((stored) => {
      if (stored) {
        setTokens(stored.tokens);
        setProfile(stored.profile);
      }
      setIsLoading(false);
    });
  }, []);

  const start = useCallback(async (result: MobileAuthResult) => {
    const tokens = { accessToken: result.accessToken, refreshToken: result.refreshToken };
    const nextProfile = { user: result.user, workspace: result.workspace };

    await Promise.all([
      writeItem(TOKENS_KEY, JSON.stringify(tokens)),
      writeItem(PROFILE_KEY, JSON.stringify(nextProfile)),
    ]);
    queryClient.clear();
    setTokens(tokens);
    setProfile(nextProfile);
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      isLoading,
      profile,
      needsOnboarding,
      finishOnboarding: () => setNeedsOnboarding(false),
      signIn: async (input) => start(await api.login(input)),
      signUp: async (input) => {
        const result = await api.register(input);
        setNeedsOnboarding(true);
        await start(result);
      },
      saveWorkspace: async (workspace) => {
        if (!profile) return;
        const next = { ...profile, workspace };
        setProfile(next);
        await writeItem(PROFILE_KEY, JSON.stringify(next));
      },
      signOut: async () => {
        const refreshToken = getTokens()?.refreshToken;
        // Signing out on this phone must work even when the server is unreachable.
        if (refreshToken) api.logout(refreshToken).catch(() => {});
        setTokens(null);
        await clearStoredSession();
        setNeedsOnboarding(false);
        setProfile(null);
        queryClient.clear();
      },
    }),
    [isLoading, profile, needsOnboarding, start]
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}
