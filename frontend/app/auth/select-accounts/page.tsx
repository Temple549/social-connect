'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { getToken } from '@/lib/auth/session';
import { apiRequest } from '@/lib/api/client';

// Account selection requires authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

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

interface ConnectionData {
  connectionId: string;
  pages: DiscoveredPage[];
  adAccounts: DiscoveredAdAccount[];
}

interface SelectionState {
  facebook?: string;
  instagram?: string;
  adAccount?: string;
}

export default function SelectAccountsPage() {
  const router = useRouter();
  const [connectionData, setConnectionData] = useState<ConnectionData | null>(null);
  const [selection, setSelection] = useState<SelectionState>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem('meta_connection');
    if (!stored) {
      router.push('/dashboard/accounts');
      return;
    }

    try {
      const data = JSON.parse(stored) as ConnectionData;
      setConnectionData(data);
    } catch {
      router.push('/dashboard/accounts');
    }
  }, [router]);

  const handleConnect = async () => {
    if (
      !connectionData ||
      (!selection.facebook && !selection.instagram && !selection.adAccount)
    ) {
      setError('Please select at least one account to connect.');
      return;
    }

    const token = getToken();
    if (!token) {
      router.push('/auth/login');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      // Connect Facebook if selected
      if (selection.facebook) {
        await apiRequest('/social-accounts/meta/select', {
          method: 'POST',
          token,
          body: JSON.stringify({
            connectionId: connectionData.connectionId,
            pageId: selection.facebook,
            platform: 'facebook',
          }),
          headers: {
            'Content-Type': 'application/json',
          },
        });
      }

      // Connect Instagram if selected
      if (selection.instagram) {
        const page = connectionData.pages.find(
          (p) => p.instagramAccount?.id === selection.instagram
        );
        if (page) {
          await apiRequest('/social-accounts/meta/select', {
            method: 'POST',
            token,
            body: JSON.stringify({
              connectionId: connectionData.connectionId,
              pageId: page.pageId,
              platform: 'instagram',
            }),
            headers: {
              'Content-Type': 'application/json',
            },
          });
        }
      }

      // Connect ad account if selected
      if (selection.adAccount) {
        await apiRequest('/social-accounts/meta/select-ad-account', {
          method: 'POST',
          token,
          body: JSON.stringify({
            connectionId: connectionData.connectionId,
            adAccountId: selection.adAccount,
          }),
          headers: {
            'Content-Type': 'application/json',
          },
        });
      }

      // Clear session storage and redirect
      sessionStorage.removeItem('meta_connection');
      router.push('/dashboard/accounts?connected=true');
    } catch (err) {
      console.error('Connection error:', err);
      setError('Failed to connect accounts. Please try again.');
      setIsLoading(false);
    }
  };

  if (!connectionData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <LoadingSpinner />
      </div>
    );
  }

  const pages = connectionData.pages ?? [];
  const hasPages = pages.length > 0;
  const hasInstagram = pages.some((p) => p.instagramAccount);
  const hasAdAccounts = (connectionData.adAccounts ?? []).length > 0;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Select Accounts to Connect</h1>
          <p className="text-gray-600 mt-2">
            Choose which accounts you want to connect to Social Connect
          </p>
        </div>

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
                        @{page.instagramAccount!.username}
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

        {!hasPages && (
          <Card>
            <div className="p-6 text-center">
              <p className="text-gray-600">
                No Facebook Pages found. You need to manage at least one Facebook Page to
                connect accounts.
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
