'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { getToken } from '@/lib/auth/session';
import { apiRequest } from '@/lib/api/client';

interface DiscoveredPage {
  pageId: string;
  pageName: string;
  instagramAccount: {
    id: string;
    username: string;
  } | null;
}

interface DiscoveredAdAccount {
  id: string;
  name: string;
  accountId: string;
}

interface CallbackResponse {
  message: string;
  connectionId: string;
  pages: DiscoveredPage[];
  adAccounts: DiscoveredAdAccount[];
}

/** Sign-ins started in the mobile app carry a marker in the OAuth state. */
function isMobileState(state: string | null): boolean {
  if (!state) return false;
  try {
    const payload = state.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).client === 'mobile';
  } catch {
    return false;
  }
}

function CallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(true);
  const [appUrl, setAppUrl] = useState<string | null>(null);

  useEffect(() => {
    const processCallback = async () => {
      const errorParam = searchParams.get('error');
      const errorDescription = searchParams.get('error_description');
      const code = searchParams.get('code');
      const state = searchParams.get('state');

      // The app finishes the connection itself: selecting accounts needs its session.
      if (isMobileState(state)) {
        const params = new URLSearchParams();
        if (code) params.set('code', code);
        if (state) params.set('state', state);
        if (errorParam) params.set('error', errorParam);
        const url = `socialconnect://auth/callback?${params.toString()}`;
        setAppUrl(url);
        window.location.replace(url);
        return;
      }

      if (errorParam) {
        setError(errorDescription || 'Authentication failed. Please try again.');
        setIsProcessing(false);
        setTimeout(() => {
          router.push('/dashboard/accounts');
        }, 3000);
        return;
      }

      if (!code || !state) {
        setError('Invalid callback parameters.');
        setIsProcessing(false);
        setTimeout(() => {
          router.push('/dashboard/accounts');
        }, 3000);
        return;
      }

      try {
        const token = getToken();
        if (!token) {
          router.push('/auth/login');
          return;
        }

        // Call backend callback endpoint
        const response = await apiRequest<CallbackResponse>(
          `/social-accounts/meta/callback?code=${code}&state=${state}`,
          {
            method: 'GET',
            token,
          }
        );

        // Store connection data and redirect to selection page
        sessionStorage.setItem('meta_connection', JSON.stringify(response));
        router.push('/auth/select-accounts');
      } catch (err) {
        console.error('Callback processing error:', err);
        setError('Failed to process connection. Please try again.');
        setIsProcessing(false);
        setTimeout(() => {
          router.push('/dashboard/accounts');
        }, 3000);
      }
    };

    processCallback();
  }, [router, searchParams]);

  if (appUrl) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="text-center">
          <p className="text-gray-900 font-medium">Return to the Social Connect app to finish.</p>
          <a
            href={appUrl}
            className="mt-4 inline-block px-4 py-2 rounded-lg bg-blue-600 text-white font-medium"
          >
            Open the app
          </a>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="max-w-md w-full p-6">
          <ErrorMessage message={error} />
          <p className="text-sm text-gray-600 mt-4 text-center">
            Redirecting to accounts page...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center">
        <LoadingSpinner />
        <p className="mt-4 text-gray-600">
          {isProcessing ? 'Processing connection...' : 'Redirecting...'}
        </p>
      </div>
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <LoadingSpinner />
          <p className="mt-4 text-gray-600">Loading...</p>
        </div>
      </div>
    }>
      <CallbackContent />
    </Suspense>
  );
}
