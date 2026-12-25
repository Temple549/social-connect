'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getToken } from '@/lib/auth/session';
import { getAdAccounts, getCampaigns, syncCampaigns, getCampaignInsights } from '@/lib/api/campaigns';
import { initiateMetaAdsConnect } from '@/lib/api/social-accounts';
import { Campaign } from '@/types/api';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pager } from '@/components/ui/Pager';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { dayIn } from '@/lib/time-zone';

export function CampaignsList() {
  const { format } = useTimeZone();
  const [selectedAdAccount, setSelectedAdAccount] = useState<string>('');
  const [page, setPage] = useState(1);
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);
  const [syncSuccess, setSyncSuccess] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const token = getToken();

  // Fetch ad accounts
  const { data: adAccounts = [], isLoading: adAccountsLoading } = useQuery({
    queryKey: ['ad-accounts'],
    queryFn: () => getAdAccounts(token!),
    enabled: !!token,
  });

  const connectedAdAccounts = adAccounts.filter((acc) => acc.status === 'connected');
  const expiredAdAccounts = adAccounts.filter((acc) => acc.status === 'expired');

  // Fetch campaigns
  const { data: campaignsData, isLoading: campaignsLoading, error } = useQuery({
    queryKey: ['campaigns', selectedAdAccount, page],
    queryFn: () => getCampaigns({ adAccountId: selectedAdAccount || undefined, page }, token!),
    enabled: !!token && connectedAdAccounts.length > 0,
  });

  const campaigns = campaignsData?.data ?? [];

  // Sync mutation
  const syncMutation = useMutation({
    mutationFn: (adAccountId: string) => syncCampaigns(adAccountId, token!),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      setSyncSuccess(`Successfully synced ${data.syncedCount} campaign(s)`);
      setTimeout(() => setSyncSuccess(null), 5000);
    },
  });

  const adsConnectMutation = useMutation({
    mutationFn: () => initiateMetaAdsConnect(token!),
    onSuccess: (data) => {
      window.location.href = data.url;
    },
  });

  const handleSync = () => {
    if (selectedAdAccount) {
      syncMutation.mutate(selectedAdAccount);
    } else if (connectedAdAccounts.length > 0) {
      syncMutation.mutate(connectedAdAccounts[0].id);
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      ACTIVE: 'bg-green-100 text-green-800',
      PAUSED: 'bg-yellow-100 text-yellow-800',
      ARCHIVED: 'bg-gray-100 text-gray-800',
      DELETED: 'bg-red-100 text-red-800',
    };

    const statusUpper = status.toUpperCase();
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
          styles[statusUpper] || 'bg-gray-100 text-gray-800'
        }`}
      >
        {status}
      </span>
    );
  };

  if (adAccountsLoading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (connectedAdAccounts.length === 0) {
    return (
      <EmptyState
        title={expiredAdAccounts.length > 0 ? 'Ad account access has expired' : 'No ad accounts connected'}
        description={
          expiredAdAccounts.length > 0
            ? `Connect again to keep monitoring ${expiredAdAccounts.map((acc) => acc.accountName).join(', ')}.`
            : 'Connect an ad account to view and monitor your advertising campaigns'
        }
        action={
          <Button onClick={() => adsConnectMutation.mutate()} disabled={adsConnectMutation.isPending}>
            {adsConnectMutation.isPending ? 'Connecting...' : 'Connect Ad Account'}
          </Button>
        }
      />
    );
  }

  return (
    <div>
      {/* Ad Account Selector and Sync */}
      <div className="flex items-center justify-between mb-6 gap-4">
        <div className="flex-1 max-w-md">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Ad Account
          </label>
          <select
            value={selectedAdAccount}
            onChange={(e) => {
              setSelectedAdAccount(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="">All Ad Accounts</option>
            {connectedAdAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.accountName}
              </option>
            ))}
          </select>
        </div>
        <Button
          onClick={handleSync}
          isLoading={syncMutation.isPending}
          disabled={syncMutation.isPending}
          className="mt-7"
        >
          {syncMutation.isPending ? 'Syncing...' : 'Sync Campaigns'}
        </Button>
      </div>

      {expiredAdAccounts.length > 0 && (
        <div className="mb-6 flex items-center justify-between gap-4 rounded-lg border border-yellow-200 bg-yellow-50 p-4">
          <p className="text-sm text-yellow-800">
            Access has expired for {expiredAdAccounts.map((acc) => acc.accountName).join(', ')}.
          </p>
          <Button size="sm" onClick={() => adsConnectMutation.mutate()} disabled={adsConnectMutation.isPending}>
            Connect again
          </Button>
        </div>
      )}

      {/* Success Message */}
      {syncSuccess && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg">
          <p className="text-green-800 font-medium">✓ {syncSuccess}</p>
        </div>
      )}

      {/* Error Message */}
      {syncMutation.error && (
        <div className="mb-6">
          <ErrorMessage
            message={
              syncMutation.error instanceof Error
                ? syncMutation.error.message
                : 'Failed to sync campaigns'
            }
          />
        </div>
      )}

      {/* Loading State */}
      {campaignsLoading && (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      )}

      {/* Error State */}
      {error && (
        <ErrorMessage
          message={error instanceof Error ? error.message : 'Failed to load campaigns'}
        />
      )}

      {/* Empty State */}
      {!campaignsLoading && !error && campaigns.length === 0 && (
        <EmptyState
          title="No campaigns found"
          description="Sync campaigns from your ad account to see them here"
        />
      )}

      {/* Campaigns List */}
      {!campaignsLoading && !error && campaigns.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Campaign Name
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Objective
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Start Date
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    End Date
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Last Synced
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {campaigns.map((campaign) => (
                  <tr key={campaign.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 text-sm font-medium text-gray-900">
                      {campaign.name}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(campaign.status)}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {campaign.objective || '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {campaign.startTime
                        ? format(campaign.startTime, 'date')
                        : '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {campaign.endTime
                        ? format(campaign.endTime, 'date')
                        : '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {campaign.lastSyncedAt
                        ? format(campaign.lastSyncedAt, 'shortDateTime')
                        : '—'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCampaign(campaign)}
                      >
                        View Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {campaignsData && (
        <Pager pagination={campaignsData.pagination} onPageChange={setPage} />
      )}

      {/* Campaign Detail Modal */}
      {selectedCampaign && (
        <CampaignDetailModal
          campaign={selectedCampaign}
          onClose={() => setSelectedCampaign(null)}
        />
      )}
    </div>
  );
}

/** Amounts are in the ad account's currency. Without it, no symbol is guessed. */
function formatMoney(amount: number, currency: string | null): string {
  return currency
    ? new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount)
    : `${amount.toLocaleString()} (currency unknown)`;
}

interface CampaignDetailModalProps {
  campaign: Campaign;
  onClose: () => void;
}

function CampaignDetailModal({ campaign, onClose }: CampaignDetailModalProps) {
  const token = getToken();
  const { zone, format } = useTimeZone();
  const [dateRange, setDateRange] = useState({
    start: dayIn(zone, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
    end: dayIn(zone, new Date()),
  });

  const { data: insights, isLoading, error } = useQuery({
    queryKey: ['campaign-insights', campaign.id, dateRange],
    queryFn: () => getCampaignInsights(campaign.id, dateRange.start, dateRange.end, token!),
    enabled: !!token,
  });

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">{campaign.name}</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
          >
            ×
          </button>
        </div>

        {/* Campaign Info */}
        <div className="mb-6 grid grid-cols-2 gap-4">
          <div>
            <p className="text-sm font-medium text-gray-500">Status</p>
            <p className="text-sm text-gray-900 mt-1">{campaign.status}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Objective</p>
            <p className="text-sm text-gray-900 mt-1">{campaign.objective || '—'}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Start Date</p>
            <p className="text-sm text-gray-900 mt-1">
              {campaign.startTime ? format(campaign.startTime, 'date') : '—'}
            </p>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">End Date</p>
            <p className="text-sm text-gray-900 mt-1">
              {campaign.endTime ? format(campaign.endTime, 'date') : '—'}
            </p>
          </div>
        </div>

        {/* Date Range Selector */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Insights Date Range (max 90 days)
          </label>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
              max={dateRange.end}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              min={dateRange.start}
              max={dayIn(zone, new Date())}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
        </div>

        {/* Insights */}
        {isLoading && (
          <div className="flex justify-center py-8">
            <LoadingSpinner />
          </div>
        )}

        {error && (
          <ErrorMessage
            message={error instanceof Error ? error.message : 'Failed to load insights'}
          />
        )}

        {insights && !isLoading && !error && (
          <dl className="grid grid-cols-2 gap-4">
            {(
              [
                ['Impressions', insights.impressions?.toLocaleString()],
                ['Clicks', insights.clicks?.toLocaleString()],
                ['Reach', insights.reach?.toLocaleString()],
                ['Spend', insights.spend === null ? undefined : formatMoney(insights.spend, insights.currency)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                <dt className="text-xs font-medium text-gray-600">{label}</dt>
                <dd className={value ? 'text-2xl font-semibold text-gray-900 mt-1' : 'text-sm text-gray-500 mt-1'}>
                  {value ?? 'Not available'}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-6">
          <Button variant="secondary" onClick={onClose} className="w-full">
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
