'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { markNotificationsSeen } from '@/lib/api/notifications';
import { NOTIFICATIONS_KEY, useNotifications } from '@/lib/hooks/useNotifications';
import type { Notifications } from '@/types/api';
import { NotificationLines } from './NotificationLines';

/** The number of new things on every page, and the list behind it. */
export function NotificationBell() {
  const queryClient = useQueryClient();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  /** What was new when it was shown. It stays marked until the list is closed. */
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());

  const { data, error, refetch, isFetching } = useNotifications();
  const { mutate: markSeen } = useMutation({
    mutationFn: markNotificationsSeen,
    // If this fails they are simply new again next time
    onSuccess: (latest) => queryClient.setQueryData<Notifications>(NOTIFICATIONS_KEY, latest),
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
          {data && <NotificationLines title="Needs you" lines={data.needsYou} marked={marked} onLeave={close} isUrgent />}
          {data && <NotificationLines title="Published" lines={data.published} marked={marked} onLeave={close} />}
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
