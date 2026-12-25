'use client';

import { MissingPermissions } from '@/components/features/MissingPermissions';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { Platform, SocialAccount } from '@/types/api';
import { useTimeZone } from '@/lib/hooks/useTimeZone';

interface SocialAccountCardProps {
  platform: Platform;
  account?: SocialAccount;
  onConnect: (options?: { rerequest?: boolean }) => void;
  onVerify: (accountId: string) => void;
  onDisconnect: (accountId: string) => void;
  isLoading?: boolean;
}

const platformConfig = {
  facebook: {
    name: 'Facebook',
    icon: '📘',
    color: 'bg-blue-500',
    requirement: 'You need a role on a Facebook Page. Personal profiles cannot be connected.',
  },
  instagram: {
    name: 'Instagram',
    icon: '📷',
    color: 'bg-pink-500',
    requirement:
      'You need a Business or Creator account linked to a Facebook Page you manage. Sign-in is through Facebook.',
  },
};

const statusConfig = {
  connected: { label: 'Connected', color: 'bg-green-100 text-green-800' },
  expired: { label: 'Expired', color: 'bg-yellow-100 text-yellow-800' },
  error: { label: 'Error', color: 'bg-red-100 text-red-800' },
  disconnected: { label: 'Disconnected', color: 'bg-gray-100 text-gray-800' },
};

const capabilityLabels = { publish: 'Publish', comments: 'Comments', insights: 'Insights' } as const;

export function SocialAccountCard({
  platform,
  account,
  onConnect,
  onVerify,
  onDisconnect,
  isLoading = false,
}: SocialAccountCardProps) {
  const config = platformConfig[platform];
  const { format } = useTimeZone();
  const status = account?.status ?? 'disconnected';
  const statusDisplay = statusConfig[status];
  const isConnected = status === 'connected';
  const missingPermissions = account?.missingPermissions ?? [];
  const lacksPageRole =
    isConnected && account?.capabilities?.publish === false && missingPermissions.length === 0;

  return (
    <Card>
      <div className="p-6 space-y-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 ${config.color} rounded-lg flex items-center justify-center text-2xl`}
            >
              {config.icon}
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{config.name}</h3>
              {account && <p className="text-sm text-gray-600">{account.accountName}</p>}
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-medium ${statusDisplay.color}`}>
            {statusDisplay.label}
          </span>
        </div>

        {!account && <p className="text-sm text-gray-600">{config.requirement}</p>}

        {account && !isConnected && (
          <p className="text-sm text-gray-600">
            Facebook no longer accepts this connection. Reconnect to keep using it.
          </p>
        )}

        {isConnected && account?.capabilities && (
          <ul className="flex flex-wrap gap-2 text-xs" aria-label="What this connection can do">
            {(Object.keys(capabilityLabels) as Array<keyof typeof capabilityLabels>).map((name) => {
              const isAllowed = account.capabilities![name];
              return (
                <li
                  key={name}
                  className={`px-2 py-1 rounded ${
                    isAllowed ? 'bg-green-50 text-green-800' : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {capabilityLabels[name]}: {isAllowed ? 'allowed' : 'not allowed'}
                </li>
              );
            })}
          </ul>
        )}

        {isConnected && account && !account.capabilities && (
          <p className="text-sm text-gray-600">
            Check this connection to see what it is allowed to do.
          </p>
        )}

        {isConnected && <MissingPermissions permissions={missingPermissions} />}

        {lacksPageRole && (
          <p className="text-sm text-yellow-800">
            Your role on this Page does not allow publishing. Ask a Page admin for content access.
          </p>
        )}

        {isConnected && account?.tokenExpiresAt && (
          <p className="text-sm text-gray-500">Expires: {format(account.tokenExpiresAt, 'date')}</p>
        )}
        {isConnected && account?.dataAccessExpiresAt && (
          <p className="text-sm text-gray-500">
            Reconnect by {format(account.dataAccessExpiresAt, 'date')} to keep data access.
          </p>
        )}

        {account?.lastCheckedAt && (
          <p className="text-xs text-gray-500">
            Last checked with Facebook: {format(account.lastCheckedAt)}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {!isConnected && (
            <Button onClick={() => onConnect()} disabled={isLoading} className="flex-1">
              {account ? 'Reconnect' : 'Connect'} {config.name}
            </Button>
          )}
          {isConnected && missingPermissions.length > 0 && (
            <Button
              onClick={() => onConnect({ rerequest: true })}
              disabled={isLoading}
              className="flex-1"
            >
              Grant permissions
            </Button>
          )}
          {account && isConnected && (
            <Button
              onClick={() => onVerify(account.id)}
              disabled={isLoading}
              variant="secondary"
              className="flex-1"
            >
              Check connection
            </Button>
          )}
          {account && (
            <Button
              onClick={() => onDisconnect(account.id)}
              disabled={isLoading}
              variant="secondary"
              className="flex-1"
            >
              Disconnect
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
