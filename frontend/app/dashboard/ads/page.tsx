'use client';

import { CampaignsList } from '@/components/features/CampaignsList';

// Ads pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function AdsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Ads Monitoring</h1>
        <p className="text-gray-600 mt-1">
          Monitor your advertising campaigns and track performance metrics
        </p>
      </div>

      <CampaignsList />
    </div>
  );
}
