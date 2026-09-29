'use client';

import { AnalyticsOverview } from '@/components/features/AnalyticsOverview';

// Analytics pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function AnalyticsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
        <p className="text-gray-600 mt-1">
          Track performance metrics across your social media platforms
        </p>
      </div>
      
      <AnalyticsOverview />
    </div>
  );
}
