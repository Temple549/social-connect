'use client';

import Link from 'next/link';

// Dashboard pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function DashboardPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Dashboard</h1>
      
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-lg font-medium text-gray-900 mb-2">Content</h3>
          <p className="text-sm text-gray-600">
            Create and manage your social media content
          </p>
          <Link
            href="/dashboard/content"
            className="mt-4 inline-block text-blue-600 hover:text-blue-700 text-sm font-medium"
          >
            View Content →
          </Link>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-lg font-medium text-gray-900 mb-2">Connected Accounts</h3>
          <p className="text-sm text-gray-600">
            Connect and manage your social media accounts
          </p>
          <Link
            href="/dashboard/accounts"
            className="mt-4 inline-block text-blue-600 hover:text-blue-700 text-sm font-medium"
          >
            Manage Accounts →
          </Link>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-lg font-medium text-gray-900 mb-2">Analytics</h3>
          <p className="text-sm text-gray-600">
            Track your social media performance
          </p>
          <Link
            href="/dashboard/analytics"
            className="mt-4 inline-block text-blue-600 hover:text-blue-700 text-sm font-medium"
          >
            View Analytics →
          </Link>
        </div>
      </div>
    </div>
  );
}
