'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { getToken } from '@/lib/auth/session';
import { MissingPermissions } from '@/components/features/MissingPermissions';
import { APIError, ensureSession } from '@/lib/api/client';
import { selectAdAccount, selectMetaAccount } from '@/lib/api/social-accounts';
import { metaDiscoverySchema } from '@/lib/contracts';
import type { MetaDiscovery } from '@/types/api';

// Account selection requires authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

interface SelectionState {
  facebook?: string;
  instagram?: string;
  adAccount?: string;
}

export default function SelectAccountsPage() {
  const router = useRouter();
  const [connectionData, setConnectionData] = useState<MetaDiscovery | null>(null);
  const [selection, setSelection] = useState<SelectionState>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem('meta_connection');
    try {
      setConnectionData(metaDiscoverySchema.parse(JSON.parse(stored ?? '')));
    } catch {
      router.push('/dashboard/accounts');
    }
  }, [router]);

  const isAdsOnly = Boolean(
    connectionData && connectionData.pages.length === 0 && connectionData.adAccounts.length > 0
  );

  const handleConnect = async () => {
    if (
      !connectionData ||
      (!selection.facebook && !selection.instagram && !selection.adAccount)
    ) {
      setError('Please select at least one account to connect.');
      return;
    }

    setIsLoading(true);
    setError(null);

    // After a reload this page starts without an access token
    const signedIn = await ensureSession().catch(() => null);
    if (signedIn === null) {
      setError('The server could not be reached. Check your connection and try again.');
      setIsLoading(false);
      return;
    }
    const token = getToken();
    if (!signedIn || !token) {
      router.push('/auth/login');
      return;
    }

    // Each account is saved on its own, so one failure does not undo the others.
    const { connectionId } = connectionData;
    const instagramPage = connectionData.pages.find(
      (page) => page.instagramAccount && page.instagramAccount.id === selection.instagram
    );
    const steps: Array<{ name: string; connect: () => Promise<unknown> }> = [];
    if (selection.facebook) {
      const pageId = selection.facebook;
      steps.push({
        name: 'Facebook',
        connect: () => selectMetaAccount({ connectionId, pageId, platform: 'facebook' }, token),
      });
    }
    if (instagramPage) {
      const { pageId } = instagramPage;
      steps.push({
        name: 'Instagram',
        connect: () => selectMetaAccount({ connectionId, pageId, platform: 'instagram' }, token),
      });
    }
    if (selection.adAccount) {
      const adAccountId = selection.adAccount;
      steps.push({
        name: 'Ad account',
        connect: () => selectAdAccount({ connectionId, adAccountId }, token),
      });
    }

    const saved: string[] = [];
    const failures: string[] = [];
    for (const step of steps) {
      try {
        await step.connect();
        saved.push(step.name);
      } catch (reason) {
        const message = reason instanceof APIError ? reason.message : 'Please try again.';
        failures.push(`${step.name} was not connected. ${message}`);
      }
    }

    if (failures.length > 0) {
      setError([...saved.map((name) => `${name} was connected.`), ...failures].join(' '));
      setIsLoading(false);
      return;
    }
    sessionStorage.removeItem('meta_connection');
    router.push(isAdsOnly ? '/dashboard/ads' : '/dashboard/accounts?connected=true');
  };

  if (!connectionData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <LoadingSpinner />
      </div>
    );
  }

  const pages = connectionData.pages;
  const hasPages = pages.length > 0;
  const hasInstagram = pages.some((p) => p.instagramAccount);
  const hasAdAccounts = connectionData.adAccounts.length > 0;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Select Accounts to Connect</h1>
          <p className="text-gray-600 mt-2">
            You are signed in to Facebook. Now choose which Page and Instagram account Social
            Connect may use.
          </p>
        </div>

        {connectionData.missingPermissions.length > 0 && (
          <div className="mb-6 space-y-2">
            <MissingPermissions permissions={connectionData.missingPermissions} />
            <p className="text-sm text-gray-600">
              You can still connect. Those features stay off until you grant them from the Accounts
              page.
            </p>
          </div>
        )}

        {error && (
          <div className="mb-6">
            <ErrorMessage message={error} />
          </div>
        )}

        {/* Facebook Pages */}
        {hasPages && (
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-3">Facebook Pages</h2>
            <div className="space-y-3">
              {pages.map((page) => (
                <Card key={page.pageId}>
                  <label className="flex items-center p-4 cursor-pointer hover:bg-gray-50">
                    <input
                      type="radio"
                      name="facebook"
                      value={page.pageId}
                      checked={selection.facebook === page.pageId}
                      onChange={(e) =>
                        setSelection({ ...selection, facebook: e.target.value })
                      }
                      className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="ml-3 text-gray-900 font-medium">{page.pageName}</span>
                    {!page.canPublish && (
                      <span className="ml-2 text-sm text-yellow-800">
                        Your role does not allow publishing
                      </span>
                    )}
                  </label>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* Instagram Accounts */}
        {hasInstagram && (
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-3">Instagram Accounts</h2>
            <div className="space-y-3">
              {pages
                .filter((p) => p.instagramAccount)
                .map((page) => (
                  <Card key={page.instagramAccount!.id}>
                    <label className="flex items-center p-4 cursor-pointer hover:bg-gray-50">
                      <input
                        type="radio"
                        name="instagram"
                        value={page.instagramAccount!.id}
                        checked={selection.instagram === page.instagramAccount!.id}
                        onChange={(e) =>
                          setSelection({ ...selection, instagram: e.target.value })
                        }
                        className="w-4 h-4 text-pink-600 focus:ring-pink-500"
                      />
                      <span className="ml-3 text-gray-900 font-medium">
                        {page.instagramAccount!.username
                          ? `@${page.instagramAccount!.username}`
                          : page.instagramAccount!.name ?? 'Instagram account'}
                      </span>
                      <span className="ml-2 text-sm text-gray-500">
                        (via {page.pageName})
                      </span>
                    </label>
                  </Card>
                ))}
            </div>
          </div>
        )}

        {hasPages && !hasInstagram && (
          <p className="mb-6 text-sm text-gray-600">
            No Instagram account found. It must be a Business or Creator account linked to one of
            these Pages.
          </p>
        )}

        {/* Ad Accounts */}
        {hasAdAccounts && (
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-3">
              Ad Accounts (Optional)
            </h2>
            <p className="text-sm text-gray-600 mb-3">
              Connect an ad account to monitor campaign performance
            </p>
            <div className="space-y-3">
              {connectionData.adAccounts.map((adAccount) => (
                <Card key={adAccount.id}>
                  <label className="flex items-center p-4 cursor-pointer hover:bg-gray-50">
                    <input
                      type="radio"
                      name="adAccount"
                      value={adAccount.accountId}
                      checked={selection.adAccount === adAccount.accountId}
                      onChange={(e) =>
                        setSelection({ ...selection, adAccount: e.target.value })
                      }
                      className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="ml-3 text-gray-900 font-medium">
                      {adAccount.name}
                    </span>
                  </label>
                </Card>
              ))}
            </div>
          </div>
        )}

        {!hasPages && !hasAdAccounts && (
          <Card>
            <div className="p-6 text-center">
              <p className="text-gray-600">
                Nothing to connect was found. You need a role on a Facebook Page, and you must
                select that Page when Facebook asks which ones to share.
              </p>
            </div>
          </Card>
        )}

        <div className="flex gap-4 mt-8">
          <Button
            onClick={() => {
              sessionStorage.removeItem('meta_connection');
              router.push('/dashboard/accounts');
            }}
            variant="secondary"
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            onClick={handleConnect}
            disabled={isLoading || (!selection.facebook && !selection.instagram && !selection.adAccount)}
            isLoading={isLoading}
            className="flex-1"
          >
            {isLoading ? 'Connecting...' : 'Connect Selected Accounts'}
          </Button>
        </div>
      </div>
    </div>
  );
}
