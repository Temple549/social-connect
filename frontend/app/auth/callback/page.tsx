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

function CallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(true);

  useEffect(() => {
    const processCallback = async () => {
      const errorParam = searchParams.get('error');
      const errorDescription = searchParams.get('error_description');
      const code = searchParams.get('code');
      const state = searchParams.get('state');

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
