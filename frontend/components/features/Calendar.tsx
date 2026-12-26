'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState, type DragEvent, type MouseEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { getCalendar } from '@/lib/api/content';
import { entriesByDay, type CalendarEntry } from '@/lib/calendar';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { PLATFORM_ICONS, PLATFORM_NAMES } from '@/lib/platforms';
import { dayAfter, dayIn, formatDay, isMonth, monthDays, shiftMonth, startOfDay } from '@/lib/time-zone';
import { CalendarPostWindow } from './CalendarPostWindow';
import { ContentStatusBadge } from './ContentStatusBadge';
import { MovePost } from './MovePost';
import { TimeZoneChoice } from './TimeZoneChoice';

const REFRESH_MS = 60_000;
/** More than this in one day are folded away. */
const SHOWN_PER_DAY = 3;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Window = { entry: CalendarEntry; moving?: { toDay?: string } };

/** After a window closes, keyboard users continue at the post, wherever it now is. */
function focusPost(id: string) {
  // Once the window has gone and handed back the focus itself
  setTimeout(() => document.querySelector<HTMLElement>(`[data-post="${id}"]`)?.focus(), 50);
}

/** A month as a grid; on narrow screens the same days as a list, without the empty ones. */
export function Calendar() {
  const router = useRouter();
  const { zone, name, format, isKnown } = useTimeZone();
  const today = dayIn(zone, new Date());
  const requested = useSearchParams().get('month');
  const month = isMonth(requested) ? requested : today.slice(0, 7);
  const days = useMemo(() => monthDays(month), [month]);

  const [open, setOpen] = useState<Window | null>(null);
  const [dragged, setDragged] = useState<CalendarEntry | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [unfolded, setUnfolded] = useState<string | null>(null);
  const [news, setNews] = useState('');

  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['calendar', zone, month],
    queryFn: () => getCalendar(startOfDay(zone, days[0]), startOfDay(zone, dayAfter(days[days.length - 1]))),
    enabled: isKnown,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: 'always',
  });
  const entries = useMemo(() => entriesByDay(data?.posts ?? [], zone), [data, zone]);
  const isEmpty = !!data && !days.some((day) => day.startsWith(month) && entries.has(day));

  const show = (next: string) => {
    setNews('');
    // Not through the router, which would ask the server for the page that is already here
    window.history.replaceState(null, '', `/dashboard/calendar?month=${next}`);
  };
  const close = () => {
    if (open) focusPost(open.entry.post.id);
    setOpen(null);
  };
  const finish = (message: string) => {
    setNews(message);
    close();
  };

  const canDropOn = (day: string) => !!dragged && day >= today && day !== dragged.day;
  const endDrag = () => {
    setDragged(null);
    setTarget(null);
  };
  const acceptDrag = (event: DragEvent, day: string) => {
    if (!canDropOn(day)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setTarget(day);
  };
  const dropHandlers = (day: string) => ({
    onDragEnter: (event: DragEvent) => acceptDrag(event, day),
    onDragOver: (event: DragEvent) => acceptDrag(event, day),
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(null);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      if (dragged && canDropOn(day)) {
        setNews('');
        setOpen({ entry: dragged, moving: { toDay: day } });
      }
      endDrag();
    },
  });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Calendar</h1>
        <Button onClick={() => router.push('/dashboard/content/new')}>Create Content</Button>
      </div>

      <div className="mb-4">
        <TimeZoneChoice />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 aria-live="polite" className="mr-2 w-44 text-lg font-semibold text-gray-900">
          {formatDay(`${month}-01`, { month: 'long', year: 'numeric' })}
        </h2>
        <Button size="sm" variant="secondary" aria-label="Previous month" onClick={() => show(shiftMonth(month, -1))}>
          ‹
        </Button>
        <Button size="sm" variant="secondary" aria-label="Next month" onClick={() => show(shiftMonth(month, 1))}>
          ›
        </Button>
        <Button size="sm" variant="secondary" onClick={() => show(today.slice(0, 7))}>
          Today
        </Button>
      </div>

      <p role="status" className={clsx('text-sm text-gray-900', (news || isPending) && 'mb-3')}>
        {news || (isPending ? 'Loading posts…' : '')}
      </p>
      {error && (
        <div className="mb-3">
          <ErrorMessage message={error.message} onRetry={() => refetch()} />
        </div>
      )}
      {data && !data.complete && (
        <p className="mb-3 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-900">
          There are more posts than the calendar can show at once. The later ones are missing here; find them under Content.
        </p>
      )}
      {isEmpty && (
        <p className="mb-3 text-sm text-gray-600">
          Nothing is scheduled this month.{' '}
          <Link href="/dashboard/content/new" className="font-medium text-blue-600 hover:text-blue-700">
            Create a post
          </Link>
        </p>
      )}

      <div aria-hidden className="hidden grid-cols-7 text-center text-xs font-medium text-gray-500 lg:grid">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className="py-2">
            {weekday}
          </span>
        ))}
      </div>
      <ol
        aria-label="Days"
        aria-busy={isPending}
        className="space-y-4 lg:grid lg:grid-cols-7 lg:space-y-0 lg:border-l lg:border-t lg:border-gray-200"
      >
        {days.map((day) => {
          const own = entries.get(day) ?? [];
          const shown = unfolded === day ? own : own.slice(0, SHOWN_PER_DAY);
          const isOutside = !day.startsWith(month);
          return (
            <li
              key={day}
              data-day={day}
              {...dropHandlers(day)}
              className={clsx(
                'min-w-0 lg:min-h-[7rem] lg:border-b lg:border-r lg:border-gray-200 lg:p-1.5',
                (isOutside || own.length === 0) && 'hidden lg:block',
                target === day ? 'bg-blue-50 ring-2 ring-inset ring-blue-500' : isOutside ? 'lg:bg-gray-50' : 'lg:bg-white',
                dragged && !canDropOn(day) && day !== dragged.day && 'lg:opacity-50'
              )}
            >
              <p className="mb-2 text-sm font-medium text-gray-900 lg:mb-1">
                <span className="lg:sr-only">{formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
                <span
                  aria-hidden
                  className={clsx(
                    'hidden h-6 min-w-[1.5rem] items-center justify-center rounded-full text-xs lg:inline-flex',
                    day === today ? 'bg-blue-600 text-white' : isOutside ? 'text-gray-500' : 'text-gray-900'
                  )}
                >
                  {Number(day.slice(-2))}
                </span>
                {day === today && <span className="text-blue-700 lg:sr-only"> (today)</span>}
              </p>
              {shown.length > 0 && (
                <ul className="space-y-1.5">
                  {shown.map((entry) => (
                    <li key={entry.post.id}>
                      <Entry
                        entry={entry}
                        time={format(entry.at, 'time')}
                        isDragged={dragged?.post.id === entry.post.id}
                        onOpen={() => {
                          setNews('');
                          setOpen({ entry });
                        }}
                        onDragStart={() => setDragged(entry)}
                        onDragEnd={endDrag}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {own.length > SHOWN_PER_DAY && (
                <button
                  type="button"
                  aria-expanded={unfolded === day}
                  onClick={() => setUnfolded(unfolded === day ? null : day)}
                  className="mt-1 rounded text-xs font-medium text-blue-600 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {unfolded === day ? 'Show fewer' : `+${own.length - SHOWN_PER_DAY} more`}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 hidden text-sm text-gray-600 lg:block">
        Drag a scheduled post to another day, or open it to change its time.
      </p>

      {open && !open.moving && (
        <CalendarPostWindow
          entry={open.entry}
          onClose={close}
          onChangeTime={() => setOpen({ entry: open.entry, moving: {} })}
          onCancelled={({ status }) =>
            finish(
              status === 'draft'
                ? 'The schedule was cancelled. The post is a draft again; you can find it under Content.'
                : 'The schedule was cancelled.'
            )
          }
        />
      )}
      {open?.moving && open.entry.waitsUntil && (
        <MovePost
          post={open.entry.post}
          from={open.entry.waitsUntil}
          toDay={open.moving.toDay}
          onClose={close}
          onMoved={(to) => finish(`Moved to ${format(to, 'dayTime')} (${name}).`)}
        />
      )}
    </div>
  );
}

interface EntryProps {
  entry: CalendarEntry;
  time: string;
  isDragged: boolean;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

/** A link, because browsers can drag links but not all of them can drag buttons. */
function Entry({ entry, time, isDragged, onOpen, onDragStart, onDragEnd }: EntryProps) {
  const { post, publications, status } = entry;
  const canMove = !!entry.waitsUntil;
  return (
    <Link
      href={`/dashboard/content/${post.id}`}
      prefetch={false}
      data-post={post.id}
      aria-haspopup="dialog"
      draggable={canMove}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', post.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={(event: MouseEvent) => {
        // Opening in a new tab still works
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        onOpen();
      }}
      className={clsx(
        'block rounded-lg border border-gray-200 bg-white p-2 text-xs text-gray-900 hover:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500 lg:p-1.5',
        canMove && 'lg:cursor-grab',
        isDragged && 'opacity-50'
      )}
    >
      <span className="flex items-center justify-between gap-1">
        <span className="font-medium">{time}</span>
        <span>
          {publications.map(({ id, platform }) => (
            <span key={id}>
              <span aria-hidden>{PLATFORM_ICONS[platform]}</span>
              <span className="sr-only"> {PLATFORM_NAMES[platform]} </span>
            </span>
          ))}
        </span>
      </span>
      <span className="my-1 block truncate">{post.caption || 'No caption'}</span>
      <ContentStatusBadge status={status} />
    </Link>
  );
}
