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
} from '@/lib/api/social-accounts';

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
    mutationFn: () => initiateMetaConnect(token!),
    onSuccess: (data) => {
      // Redirect to Meta OAuth
      window.location.href = data.url;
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

  const accounts = data?.accounts || [];
  const facebookAccount = accounts.find((acc) => acc.platform === 'facebook');
  const instagramAccount = accounts.find((acc) => acc.platform === 'instagram');

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Connected Accounts</h1>
        <p className="text-gray-600 mt-1">
          Connect your social media accounts to publish and manage content
        </p>
      </div>

      {showSuccess && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg">
          <p className="text-green-800 font-medium">
            ✓ Accounts connected successfully!
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <SocialAccountCard
          platform="facebook"
          account={facebookAccount}
          onConnect={() => connectMutation.mutate()}
          onDisconnect={(id) => disconnectMutation.mutate(id)}
          isLoading={connectMutation.isPending || disconnectMutation.isPending}
        />
        <SocialAccountCard
          platform="instagram"
          account={instagramAccount}
          onConnect={() => connectMutation.mutate()}
          onDisconnect={(id) => disconnectMutation.mutate(id)}
          isLoading={connectMutation.isPending || disconnectMutation.isPending}
        />
      </div>

      {connectMutation.error && (
        <div className="mt-4">
          <ErrorMessage message="Failed to initiate connection. Please try again." />
        </div>
      )}

      {disconnectMutation.error && (
        <div className="mt-4">
          <ErrorMessage message="Failed to disconnect account. Please try again." />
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
