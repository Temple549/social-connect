'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { APIError, ensureSession } from '@/lib/api/client';
import { completeMetaConnect } from '@/lib/api/social-accounts';
import { getToken } from '@/lib/auth/session';

const CANCELLED = 'You cancelled the Facebook request, so nothing was connected.';
const FAILED = 'Facebook did not complete the request, so nothing was connected. Please try again.';

export default function OAuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const hasStarted = useRef(false);

  useEffect(() => {
    // The code works once, and React runs effects twice in development.
    if (hasStarted.current) return;
    hasStarted.current = true;

    const result = new URLSearchParams(window.location.hash.slice(1));
    // Take the code out of the address bar and browser history straight away.
    window.history.replaceState(null, '', window.location.pathname);

    const code = result.get('code');
    const state = result.get('state');
    if (!code || !state) {
      setError(result.get('error') === 'denied' ? CANCELLED : FAILED);
      return;
    }

    // This page was opened by Facebook, so it starts without an access token
    ensureSession()
      .then(async (signedIn) => {
        if (!signedIn) {
          setError('Your session ended before the connection finished. Please sign in and try again.');
          return;
        }
        const discovery = await completeMetaConnect({ code, state }, getToken()!);
        sessionStorage.setItem('meta_connection', JSON.stringify(discovery));
        router.replace('/auth/select-accounts');
      })
      .catch((reason: unknown) => {
        setError(reason instanceof APIError ? reason.message : FAILED);
      });
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      {error ? (
        <div className="max-w-md w-full p-6">
          <ErrorMessage
            title="Not connected"
            message={error}
            action={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => router.replace('/dashboard/accounts')}
              >
                Back to accounts
              </Button>
            }
          />
        </div>
      ) : (
        <div className="text-center" role="status">
          <LoadingSpinner />
          <p className="mt-4 text-gray-600">Finishing your Facebook connection...</p>
        </div>
      )}
    </div>
  );
}
