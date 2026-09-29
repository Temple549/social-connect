'use client';

import { SocialAccount } from '@/types/api';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

interface SocialAccountCardProps {
  platform: 'facebook' | 'instagram';
  account?: SocialAccount;
  onConnect: () => void;
  onDisconnect: (accountId: string) => void;
  isLoading?: boolean;
}

const platformConfig = {
  facebook: {
    name: 'Facebook',
    icon: '📘',
    color: 'bg-blue-500',
  },
  instagram: {
    name: 'Instagram',
    icon: '📷',
    color: 'bg-pink-500',
  },
};

const statusConfig = {
  connected: {
    label: 'Connected',
    color: 'bg-green-100 text-green-800',
  },
  expired: {
    label: 'Expired',
    color: 'bg-yellow-100 text-yellow-800',
  },
  error: {
    label: 'Error',
    color: 'bg-red-100 text-red-800',
  },
  disconnected: {
    label: 'Disconnected',
    color: 'bg-gray-100 text-gray-800',
  },
};

export function SocialAccountCard({
  platform,
  account,
  onConnect,
  onDisconnect,
  isLoading = false,
}: SocialAccountCardProps) {
  const config = platformConfig[platform];
  const status = account?.status || 'disconnected';
  const statusDisplay = statusConfig[status];

  const needsReconnect = status === 'expired' || status === 'error';

  return (
    <Card>
      <div className="p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className={`w-12 h-12 ${config.color} rounded-lg flex items-center justify-center text-2xl`}>
              {config.icon}
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{config.name}</h3>
              {account && (
                <p className="text-sm text-gray-600">{account.accountName}</p>
              )}
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-medium ${statusDisplay.color}`}>
            {statusDisplay.label}
          </span>
        </div>

        {account && status === 'connected' && account.tokenExpiresAt && (
          <p className="text-sm text-gray-500 mb-4">
            Expires: {new Date(account.tokenExpiresAt).toLocaleDateString()}
          </p>
        )}

        <div className="flex gap-2">
          {!account || needsReconnect ? (
            <Button
              onClick={onConnect}
              disabled={isLoading}
              className="w-full"
            >
              {needsReconnect ? 'Reconnect' : 'Connect'} {config.name}
            </Button>
          ) : (
            <Button
              onClick={() => onDisconnect(account.id)}
              disabled={isLoading}
              variant="secondary"
              className="w-full"
            >
              Disconnect
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
