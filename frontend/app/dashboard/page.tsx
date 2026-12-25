'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  AccountStates,
  ComingUp,
  FirstSteps,
  HomePartLoading,
  LatestDrafts,
  LatestPosts,
  OpenComments,
} from '@/components/features/HomeParts';
import { NotificationLines } from '@/components/features/NotificationLines';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { APIError } from '@/lib/api/client';
import { getDashboard } from '@/lib/api/dashboard';
import { getMetaAccounts } from '@/lib/api/social-accounts';
import { getToken } from '@/lib/auth/session';
import { useNotifications } from '@/lib/hooks/useNotifications';
import { useTimeZone } from '@/lib/hooks/useTimeZone';

// Dashboard pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

/** Coming back to this page always shows the present state. */
const FRESH = { refetchOnMount: 'always', refetchOnWindowFocus: 'always' } as const;

interface ProblemProps {
  what: string;
  query: { data?: unknown; error: Error | null; refetch: () => unknown };
}

/** Each request fails alone. What was read before stays on the page. */
function Problem({ what, query: { data, error, refetch } }: ProblemProps) {
  if (!error) return null;
  return (
    <div role="alert">
      <ErrorMessage
        title={data ? `${what} may be out of date` : `${what} could not be loaded`}
        message={
          error instanceof APIError
            ? error.message
            : 'The server could not be reached. Check your connection and try again.'
        }
        onRetry={() => refetch()}
      />
    </div>
  );
}

export default function DashboardPage() {
  const { name: zoneName } = useTimeZone();
  const home = useQuery({ queryKey: ['dashboard'], queryFn: getDashboard, refetchInterval: 60_000, ...FRESH });
  const accounts = useQuery({ queryKey: ['meta-accounts'], queryFn: () => getMetaAccounts(getToken()!), ...FRESH });
  // The bell reports it if these cannot be read
  const { data: notifications } = useNotifications();

  const needsYou = notifications?.needsYou ?? [];
  const hasPublished = !!home.data && home.data.latestPosts.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-600">Times are {zoneName} time.</p>
        </div>
        <Link
          href="/dashboard/content/new"
          className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 font-medium text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
        >
          Create post
        </Link>
      </div>

      {needsYou.length > 0 && (
        <section aria-label="Needs you" className="rounded-lg border border-red-200 bg-white shadow-sm">
          <NotificationLines title="Needs you" lines={needsYou} isUrgent />
        </section>
      )}

      <Problem what="Your posts and comments" query={home} />
      <Problem what="Your accounts" query={accounts} />

      {(home.isPending || accounts.isPending) && <p role="status" className="sr-only">Loading your dashboard</p>}
      <div className="grid items-start gap-6 md:grid-cols-2">
        {home.isPending &&
          ['Coming up', 'Latest posts', 'Comments without an answer'].map((title) => (
            <HomePartLoading key={title} title={title} />
          ))}
        {home.data && !hasPublished && accounts.isPending && <HomePartLoading title="First steps" />}
        {home.data && !hasPublished && accounts.data && (
          <FirstSteps isConnected={accounts.data.some(({ status }) => status === 'connected')} dashboard={home.data} />
        )}
        {home.data && <ComingUp posts={home.data.comingUp} />}
        {home.data && hasPublished && <LatestPosts posts={home.data.latestPosts} />}
        {home.data && hasPublished && <OpenComments comments={home.data.comments} hasMore={home.data.moreComments} />}
        {home.data && <LatestDrafts drafts={home.data.drafts} />}
        {accounts.isPending && <HomePartLoading title="Accounts" />}
        {accounts.data && <AccountStates accounts={accounts.data} />}
      </div>
    </div>
  );
}
