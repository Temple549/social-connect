'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { endpoints, ensureSession, request } from '@/lib/api/client';
import {
  announceSignOut,
  clearSession,
  isAuthenticated,
  loginAddress,
  onSignOutElsewhere,
} from '@/lib/auth/session';
import { useSignedIn } from '@/lib/hooks/useSignedIn';
import { DashboardHeader } from '@/components/features/DashboardHeader';
import { ErrorMessage, ErrorPage } from '@/components/ui/ErrorMessage';
import { LoadingPage } from '@/components/ui/LoadingSpinner';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, workspace } = useSignedIn();
  const [session, setSession] = useState<'checking' | 'open' | 'unreachable'>('checking');
  const [signOutFailed, setSignOutFailed] = useState(false);

  const check = useCallback(() => {
    setSession('checking');
    ensureSession().then(
      (signedIn) => (signedIn ? setSession('open') : router.replace(loginAddress())),
      () => setSession('unreachable')
    );
  }, [router]);
  useEffect(check, [check]);

  useEffect(
    () =>
      onSignOutElsewhere(() => {
        if (!isAuthenticated()) return;
        clearSession();
        window.location.assign('/auth/login');
      }),
    []
  );

  const handleLogout = async () => {
    setSignOutFailed(false);
    try {
      await request(endpoints.logout);
    } catch {
      // The login still works, so saying anything else could leave an account open
      setSignOutFailed(true);
      return;
    }
    clearSession();
    announceSignOut();
    // A full load also clears what this user has seen from memory
    window.location.assign('/');
  };

  if (session === 'unreachable') {
    return <ErrorPage message="The server could not be reached. Check your connection and try again." onRetry={check} />;
  }
  if (session === 'checking') {
    return <LoadingPage />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <DashboardHeader user={user} workspace={workspace} onLogout={handleLogout} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {signOutFailed && (
          <div role="alert" className="mb-6">
            <ErrorMessage
              title="You are still signed in"
              message="The server could not be reached. Try again before you leave this computer."
              onRetry={handleLogout}
            />
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
