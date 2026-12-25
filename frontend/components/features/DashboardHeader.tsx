'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { User, Workspace } from '@/types/api';
import { NotificationBell } from './NotificationBell';

const LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/dashboard/content', label: 'Content' },
  { href: '/dashboard/calendar', label: 'Calendar' },
  { href: '/dashboard/accounts', label: 'Accounts' },
  { href: '/dashboard/comments', label: 'Comments' },
  { href: '/dashboard/analytics', label: 'Analytics' },
  { href: '/dashboard/ads', label: 'Ads' },
];

interface DashboardHeaderProps {
  user: User | null;
  workspace: Workspace | null;
  onLogout: () => void;
}

/**
 * The links share a row with the logo only where everything fits (xl). Below that they
 * get a row of their own. Names shorten instead of pushing into anything else.
 */
export function DashboardHeader({ user, workspace, onLogout }: DashboardHeaderProps) {
  const pathname = usePathname();
  const isCurrent = (href: string) =>
    href === '/dashboard' ? pathname === href : Boolean(pathname?.startsWith(href));

  return (
    <header className="bg-white shadow-sm border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center">
        <p className="flex h-14 flex-shrink-0 items-center text-xl font-bold text-gray-900 xl:h-16">
          Social Connect
        </p>

        <div className="ml-auto flex h-14 min-w-0 flex-1 items-center justify-end gap-4 pl-4 text-sm xl:order-3 xl:h-16 xl:max-w-sm">
          {workspace && (
            <span className="hidden min-w-0 truncate text-gray-600 sm:block" title={workspace.name}>
              {workspace.name}
            </span>
          )}
          {user && (
            <span
              className="hidden min-w-0 truncate text-gray-700 sm:block"
              title={`${user.firstName} ${user.lastName}`}
            >
              {user.firstName} {user.lastName}
            </span>
          )}
          <NotificationBell />
          <button
            type="button"
            onClick={onLogout}
            className="flex-shrink-0 text-gray-500 hover:text-gray-700"
          >
            Logout
          </button>
        </div>

        <nav
          aria-label="Main"
          className="flex w-full gap-6 overflow-x-auto border-t border-gray-200 xl:order-2 xl:ml-8 xl:w-auto xl:gap-8 xl:border-t-0"
        >
          {LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isCurrent(href) ? 'page' : undefined}
              className={`flex-shrink-0 border-b-2 py-3 text-sm font-medium xl:py-5 ${
                isCurrent(href)
                  ? 'border-blue-600 text-gray-900'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
