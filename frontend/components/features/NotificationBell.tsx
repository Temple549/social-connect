'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { getNotifications, markNotificationsSeen } from '@/lib/api/notifications';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { PLATFORM_NAMES } from '@/lib/platforms';
import type { Notification, Notifications } from '@/types/api';

const KEY = ['notifications'];
const REFRESH_MS = 60_000;

/** The number of new things on every page, and the list behind it. */
export function NotificationBell() {
  const queryClient = useQueryClient();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  /** What was new when it was shown. It stays marked until the list is closed. */
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());

  const { data, error, refetch, isFetching } = useQuery({
    queryKey: KEY,
    queryFn: getNotifications,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: 'always',
  });
  const { mutate: markSeen } = useMutation({
    mutationFn: markNotificationsSeen,
    // If this fails they are simply new again next time
    onSuccess: (latest) => queryClient.setQueryData<Notifications>(KEY, latest),
  });

  // Also for what arrives while the list is open
  useEffect(() => {
    if (!isOpen || !data || data.newCount === 0) return;
    const fresh = [...data.needsYou, ...data.published].filter(({ isNew }) => isNew);
    setMarked((before) => new Set([...before, ...fresh.map((line) => line.id)]));
    markSeen(fresh.map(({ at }) => at).sort().at(-1)!);
  }, [isOpen, data, markSeen]);

  const close = () => {
    setIsOpen(false);
    setMarked(new Set());
  };

  useEffect(() => {
    if (!isOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  const newCount = data?.newCount ?? 0;
  const newProblems = data?.needsYou.filter(({ isNew }) => isNew).length ?? 0;
  const isEmpty = data && data.needsYou.length === 0 && data.published.length === 0;

  return (
    <div ref={box} className="relative flex-shrink-0">
      <button
        ref={button}
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        aria-label={newCount > 0 ? `Notifications, ${newCount} new` : 'Notifications'}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
        className="relative rounded p-1 text-gray-500 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        <svg aria-hidden className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {newCount > 0 && (
          <span
            aria-hidden
            className={clsx(
              'absolute -right-1 -top-1 min-w-[1.25rem] rounded-full px-1 text-center text-xs font-medium leading-5 text-white',
              newProblems > 0 ? 'bg-red-600' : 'bg-blue-600'
            )}
          >
            {newCount > 9 ? '9+' : newCount}
          </span>
        )}
      </button>
      <span role="status" className="sr-only">
        {newProblems > 0 && !isOpen && `${newProblems} new ${newProblems === 1 ? 'thing needs' : 'things need'} you`}
      </span>

      {isOpen && (
        <section
          id={id}
          aria-label="Notifications"
          className="fixed inset-x-2 top-14 z-40 max-h-[75vh] overflow-y-auto rounded-lg border border-gray-200 bg-white text-left shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          {data && <Group title="Needs you" lines={data.needsYou} marked={marked} onLeave={close} isUrgent />}
          {data && <Group title="Published" lines={data.published} marked={marked} onLeave={close} />}
          {isEmpty && <p className="p-4 text-sm text-gray-600">Nothing new. Results of your posts appear here.</p>}
          {data && !data.complete && (
            <p className="border-t border-gray-100 p-4 text-sm text-gray-600">Older ones are not shown here.</p>
          )}
          {!data && !error && <p className="p-4 text-sm text-gray-600">Loading…</p>}
          {error && (
            <div role="alert" className="space-y-3 border-t border-gray-100 p-4 text-sm text-gray-900">
              <p>{data ? 'This list may be out of date.' : 'The notifications could not be loaded.'}</p>
              <Button size="sm" variant="secondary" onClick={() => refetch()} isLoading={isFetching}>
                Try Again
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

interface GroupProps {
  title: string;
  lines: Notification[];
  marked: ReadonlySet<string>;
  onLeave: () => void;
  isUrgent?: boolean;
}

function Group({ title, lines, marked, onLeave, isUrgent = false }: GroupProps) {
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
