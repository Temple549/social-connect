'use client';

import { Suspense, useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { SocialAccountCard } from '@/components/features/SocialAccountCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { getToken } from '@/lib/auth/session';
import {
  getMetaAccounts,
  initiateMetaConnect,
  disconnectMetaAccount,
  verifyMetaAccount,
} from '@/lib/api/social-accounts';
import { APIError } from '@/lib/api/client';
import { Button } from '@/components/ui/Button';
import type { Platform, SocialAccount } from '@/types/api';

const messageOf = (error: unknown, fallback: string) =>
  error instanceof APIError ? error.message : fallback;

function AccountsContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [token, setToken] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    const authToken = getToken();
    if (!authToken) {
      router.push('/auth/login');
      return;
    }
    setToken(authToken);

    // Show success message if redirected after connection
    if (searchParams.get('connected') === 'true') {
      setShowSuccess(true);
      // Clear the query parameter
      router.replace('/dashboard/accounts');
      // Hide success message after 5 seconds
      setTimeout(() => setShowSuccess(false), 5000);
    }
  }, [router, searchParams]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () => getMetaAccounts(token!),
    enabled: !!token,
  });

  const connectMutation = useMutation({
    mutationFn: (options: { rerequest?: boolean }) => initiateMetaConnect(token!, options),
    onSuccess: (data) => {
      // Redirect to Meta OAuth
      window.location.href = data.url;
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (accountId: string) => verifyMetaAccount(accountId, token!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-accounts'] });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (accountId: string) => disconnectMetaAccount(accountId, token!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meta-accounts'] });
    },
  });

  if (!token || isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[400px]">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-6">Connected Accounts</h1>
        <ErrorMessage message="Failed to load connected accounts. Please try again." />
      </div>
    );
  }

  const accounts = data ?? [];
  // One card per connected account, and an empty card for a platform without any.
  const cards = (['facebook', 'instagram'] as const).flatMap(
    (platform): Array<{ platform: Platform; account?: SocialAccount }> => {
      const connected = accounts.filter((account) => account.platform === platform);
      return connected.length > 0
        ? connected.map((account) => ({ platform, account }))
        : [{ platform }];
    }
  );
  const isBusy =
    connectMutation.isPending || verifyMutation.isPending || disconnectMutation.isPending;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Connected Accounts</h1>
          <p className="text-gray-600 mt-1">
            Connect your social media accounts to publish and manage content
          </p>
        </div>
        {accounts.length > 0 && (
          <Button variant="secondary" onClick={() => connectMutation.mutate({})} disabled={isBusy}>
            Connect another account
          </Button>
        )}
      </div>

      {showSuccess && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg">
          <p className="text-green-800 font-medium">
            ✓ Accounts connected successfully!
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {cards.map(({ platform, account }) => (
          <SocialAccountCard
            key={account?.id ?? platform}
            platform={platform}
            account={account}
            onConnect={(options) => connectMutation.mutate(options ?? {})}
            onVerify={(id) => verifyMutation.mutate(id)}
            onDisconnect={(id) => disconnectMutation.mutate(id)}
            isLoading={isBusy}
          />
        ))}
      </div>

      {connectMutation.error && (
        <div className="mt-4">
          <ErrorMessage
            message={messageOf(connectMutation.error, 'Failed to initiate connection. Please try again.')}
          />
        </div>
      )}

      {verifyMutation.error && (
        <div className="mt-4">
          <ErrorMessage
            message={messageOf(verifyMutation.error, 'Failed to check the connection. Please try again.')}
          />
        </div>
      )}

      {disconnectMutation.error && (
        <div className="mt-4">
          <ErrorMessage
            message={messageOf(disconnectMutation.error, 'Failed to disconnect account. Please try again.')}
          />
        </div>
      )}
    </div>
  );
}

export default function AccountsPage() {
  return (
    <Suspense fallback={
      <div className="flex justify-center items-center min-h-[400px]">
        <LoadingSpinner />
      </div>
    }>
      <AccountsContent />
    </Suspense>
  );
}
