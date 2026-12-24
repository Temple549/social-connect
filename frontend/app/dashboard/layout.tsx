'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isAuthenticated, getUser, getWorkspace, clearSession } from '@/lib/auth/session';
import { DashboardHeader } from '@/components/features/DashboardHeader';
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
      <DashboardHeader user={user} workspace={workspace} onLogout={handleLogout} />

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
