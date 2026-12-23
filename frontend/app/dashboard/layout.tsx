'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isAuthenticated, getUser, getWorkspace, clearSession } from '@/lib/auth/session';
import { LoadingPage } from '@/components/ui/LoadingSpinner';
import type { User, Workspace } from '@/types/api';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [isChecking, setIsChecking] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.push('/auth/login');
      return;
    }

    setUser(getUser());
    setWorkspace(getWorkspace());
    setIsChecking(false);
  }, [router]);

  const handleLogout = () => {
    clearSession();
    router.push('/');
  };

  if (isChecking) {
    return <LoadingPage />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Navigation */}
      <nav className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex">
              <div className="flex-shrink-0 flex items-center">
                <h1 className="text-xl font-bold text-gray-900">Social Connect</h1>
              </div>
              <div className="hidden sm:ml-6 sm:flex sm:space-x-8">
                <Link
                  href="/dashboard"
                  className="border-transparent text-gray-900 hover:border-gray-300 hover:text-gray-700 inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
                >
                  Dashboard
                </Link>
                <Link
                  href="/dashboard/content"
                  className="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
                >
                  Content
                </Link>
                <Link
                  href="/dashboard/accounts"
                  className="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
                >
                  Accounts
                </Link>
                <Link
                  href="/dashboard/comments"
                  className="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
                >
                  Comments
                </Link>
                <Link
                  href="/dashboard/analytics"
                  className="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
                >
                  Analytics
                </Link>
                <Link
                  href="/dashboard/ads"
                  className="border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium"
                >
                  Ads
                </Link>
              </div>
            </div>
            <div className="flex items-center">
              {workspace && (
                <span className="text-sm text-gray-600 mr-4">
                  {workspace.name}
                </span>
              )}
              {user && (
                <div className="flex items-center gap-4">
                  <span className="text-sm text-gray-700">
                    {user.firstName} {user.lastName}
                  </span>
                  <button
                    onClick={handleLogout}
                    className="text-sm text-gray-500 hover:text-gray-700"
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="sm:hidden border-t border-gray-200">
            <div className="flex gap-5 overflow-x-auto py-3" aria-label="Mobile navigation">
              <Link href="/dashboard" className="flex-shrink-0 text-sm font-medium text-gray-700">Dashboard</Link>
              <Link href="/dashboard/content" className="flex-shrink-0 text-sm font-medium text-gray-700">Content</Link>
              <Link href="/dashboard/accounts" className="flex-shrink-0 text-sm font-medium text-gray-700">Accounts</Link>
              <Link href="/dashboard/comments" className="flex-shrink-0 text-sm font-medium text-gray-700">Comments</Link>
              <Link href="/dashboard/analytics" className="flex-shrink-0 text-sm font-medium text-gray-700">Analytics</Link>
              <Link href="/dashboard/ads" className="flex-shrink-0 text-sm font-medium text-gray-700">Ads</Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
