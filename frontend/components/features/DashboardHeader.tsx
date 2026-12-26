'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '@/components/ui/Logo';
import type { User, Workspace } from '@/types/api';
import { NotificationBell } from './NotificationBell';
import { ThemeButton } from './ThemeChoice';
import { APP_NAME } from '@/lib/contracts/brand';

const LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/dashboard/content', label: 'Content' },
  { href: '/dashboard/calendar', label: 'Calendar' },
  { href: '/dashboard/accounts', label: 'Accounts' },
  { href: '/dashboard/comments', label: 'Comments' },
  { href: '/dashboard/analytics', label: 'Analytics' },
  { href: '/dashboard/ads', label: 'Ads' },
];

const SETTINGS = '/dashboard/settings';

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
          {/* On a phone there is room for the name only */}
          <Logo className="mr-2 hidden h-7 w-7 sm:block" />
          {APP_NAME}
        </p>

        <div className="ml-auto flex h-14 min-w-0 flex-1 items-center justify-end gap-4 pl-4 text-sm xl:order-3 xl:h-16 xl:max-w-sm">
          {workspace && (
            <span className="hidden min-w-0 truncate text-gray-600 sm:block" title={workspace.name}>
              {workspace.name}
            </span>
          )}
          {user && (
            <Link
              href={SETTINGS}
              aria-label={`Settings of ${user.firstName} ${user.lastName}`}
              aria-current={isCurrent(SETTINGS) ? 'page' : undefined}
              title="Settings"
              className={`flex min-w-0 items-center gap-1.5 rounded p-1 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                isCurrent(SETTINGS) ? 'font-medium text-gray-900' : 'text-gray-700'
              }`}
            >
              <svg aria-hidden className="h-6 w-6 flex-shrink-0 sm:h-4 sm:w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                <path strokeLinecap="round" d="M4 7h9m5 0h2M4 17h2m5 0h9" />
                <circle cx="15.5" cy="7" r="2.5" />
                <circle cx="8.5" cy="17" r="2.5" />
              </svg>
              {/* On a phone there is room for the symbol only */}
              <span className="hidden truncate sm:block">
                {user.firstName} {user.lastName}
              </span>
            </Link>
          )}
          <ThemeButton />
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
