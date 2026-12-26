'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { LoadingPage } from '@/components/ui/LoadingSpinner';
import { APIError, endpoints, ensureSession, request } from '@/lib/api/client';
import { getToken } from '@/lib/auth/session';

type View = 'loading' | 'confirm' | 'verified' | 'invalid' | 'resent';

const linkStyle = 'font-medium text-blue-600 hover:text-blue-500';

/**
 * Opening the link does not verify anything by itself: mail scanners open links too.
 * The token leaves the address bar at once, so it is not kept in history or shared.
 */
export default function VerifyEmailPage() {
  const [view, setView] = useState<View>('loading');
  const [token, setToken] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get('token');
    if (fromLink) {
      setToken(fromLink);
      window.history.replaceState(null, '', window.location.pathname);
    }
    // Only decides which links are offered, so a failure changes nothing
    ensureSession().then(setSignedIn, () => undefined);
    // React runs effects twice in development, and the second time the token is gone
    setView((current) => (fromLink ? 'confirm' : current === 'loading' ? 'invalid' : current));
  }, []);

  const perform = async (action: () => Promise<View>) => {
    setError('');
    setIsWorking(true);
    try {
      setView(await action());
    } catch (failure) {
      setError(
        failure instanceof APIError
          ? failure.message
          : 'We could not reach the server. Check your connection and try again.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const verify = () =>
    perform(async () => {
      try {
        await request(endpoints.verifyEmail, { body: { token } });
        return 'verified';
      } catch (failure) {
        // 401: unknown, used or expired. Anything else may work when tried again.
        if (failure instanceof APIError && [400, 401, 404].includes(failure.status)) return 'invalid';
        throw failure;
      }
    });

  const resend = () =>
    perform(async () => {
      await request(endpoints.resendVerification, { token: getToken() ?? undefined });
      return 'resent';
    });

  if (view === 'loading') return <LoadingPage />;

  const next = signedIn ? (
    <Link href="/dashboard" className={linkStyle}>Go to your dashboard</Link>
  ) : (
    <Link href="/auth/login" className={linkStyle}>Sign in</Link>
  );

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
      <div className="max-w-md w-full space-y-6 text-center">
        {view === 'confirm' && (
          <>
            <h1 className="text-3xl font-bold text-gray-900">Verify your email</h1>
            <p className="text-sm text-gray-600">Confirm that this email address belongs to you.</p>
            <Button className="w-full" onClick={verify} isLoading={isWorking} disabled={isWorking}>
              Verify email address
            </Button>
          </>
        )}
        {view === 'verified' && (
          <div role="status" className="space-y-4">
            <h1 className="text-3xl font-bold text-gray-900">Email verified</h1>
            <p className="text-sm text-gray-600">Thank you. Your email address is confirmed.</p>
            <p className="text-sm">{next}</p>
          </div>
        )}
        {view === 'invalid' && (
          <>
            <h1 className="text-3xl font-bold text-gray-900">This link does not work</h1>
            <p className="text-sm text-gray-600">
              It may be incomplete, expired or already used. If you verified your email before, there is
              nothing more to do.
            </p>
            {signedIn ? (
              <Button className="w-full" onClick={resend} isLoading={isWorking} disabled={isWorking}>
                Send a new link
              </Button>
            ) : (
              <p className="text-sm text-gray-600">Sign in, then open this page again to get a new link.</p>
            )}
            <p className="text-sm">{next}</p>
          </>
        )}
        {view === 'resent' && (
          <div role="status" className="space-y-4">
            <h1 className="text-3xl font-bold text-gray-900">Check your inbox</h1>
            <p className="text-sm text-gray-600">
              If your address still needs verifying, a new link is on its way. It works for 24 hours.
            </p>
            <p className="text-sm">{next}</p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </main>
  );
}
