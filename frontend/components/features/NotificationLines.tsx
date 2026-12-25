import clsx from 'clsx';
import Link from 'next/link';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { PLATFORM_NAMES } from '@/lib/platforms';
import type { Notification } from '@/types/api';

const NONE: ReadonlySet<string> = new Set();

interface NotificationLinesProps {
  title: string;
  lines: Notification[];
  /** Shown as new although the server no longer says so. */
  marked?: ReadonlySet<string>;
  onLeave?: () => void;
  isUrgent?: boolean;
}

/** One group of notifications, in the bell and on the home page. Each leads to where it is solved. */
export function NotificationLines({ title, lines, marked = NONE, onLeave, isUrgent = false }: NotificationLinesProps) {
  const { format } = useTimeZone();
  if (lines.length === 0) return null;
  return (
    <div className="border-t border-gray-100 first:border-t-0">
      <h2 className={clsx('px-4 pt-3 text-sm font-semibold', isUrgent ? 'text-red-700' : 'text-gray-600')}>{title}</h2>
      <ul className="pb-2">
        {lines.map((line) => {
          const { heading, details } = describe(line, (value) => format(value, 'date'));
          return (
            <li key={line.id}>
              <Link
                href={line.contentId ? `/dashboard/content/${line.contentId}` : '/dashboard/accounts'}
                onClick={onLeave}
                className="block px-4 py-2 text-sm hover:bg-gray-50 focus:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-words font-medium text-gray-900">{heading}</span>
                  <span className="flex-shrink-0 text-xs text-gray-500">
                    {(line.isNew || marked.has(line.id)) && <strong className="font-medium text-blue-700">New · </strong>}
                    {format(line.at, 'shortDateTime')}
                  </span>
                </span>
                {line.contentId && (
                  <span className="mt-0.5 block truncate text-gray-600">{line.caption || 'No caption'}</span>
                )}
                {details && <span className="mt-0.5 block break-words text-gray-600">{details}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function describe(line: Notification, formatDate: (value: string) => string): { heading: string; details?: string } {
  const where = line.platforms.map((platform) => PLATFORM_NAMES[platform]).join(' and ');
  const waiting = line.waitingPosts
    ? ` ${line.waitingPosts} ${line.waitingPosts === 1 ? 'post is' : 'posts are'} waiting for it.`
    : '';
  switch (line.kind) {
    case 'post_failed':
      return { heading: `Not published to ${where}`, details: line.reason ?? undefined };
    case 'post_unclear':
      return { heading: `Did this post appear on ${where}?`, details: 'Look at the account, then tell us what you see.' };
    case 'post_published':
      return { heading: `Published to ${where}` };
    case 'account_ended':
      return { heading: `Reconnect ${line.accountName}`, details: `The connection to ${where} ended.${waiting}` };
    case 'account_ending':
      return {
        heading: `Access to ${line.accountName} ends on ${formatDate(line.endsAt!)}`,
        details: `Reconnect the ${where} account before then.${waiting}`,
      };
  }
}
