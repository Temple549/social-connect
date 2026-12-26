import clsx from 'clsx';
import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { DASHBOARD_METRICS, POST_METRICS } from '@/lib/contracts';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { commentsAnchor, PLATFORM_NAMES } from '@/lib/platforms';
import type { Dashboard, Platform, SocialAccount } from '@/types/api';

const FOCUS = 'focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500';
const namesOf = (platforms: Platform[]) => platforms.map((platform) => PLATFORM_NAMES[platform]).join(' and ');

interface HomePartProps {
  title: string;
  /** Where all of it can be seen. */
  link?: { href: string; label: string };
  children: ReactNode;
}

export function HomePart({ title, link, children }: HomePartProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-lg border border-gray-200 bg-white pb-2 shadow-sm">
      <div className="flex items-baseline justify-between gap-3 px-4 pb-2 pt-4">
        <h2 id={id} className="text-base font-semibold text-gray-900">{title}</h2>
        {link && (
          <Link href={link.href} className="flex-shrink-0 rounded text-sm font-medium text-blue-600 hover:text-blue-700">
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Keeps the place of a part while it is loading. */
export function HomePartLoading({ title }: { title: string }) {
  return (
    <HomePart title={title}>
      <div aria-hidden className="space-y-3 px-4 py-2">
        {[0, 1, 2].map((line) => (
          <div key={line} className="h-9 rounded bg-gray-100" />
        ))}
      </div>
    </HomePart>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="px-4 pb-2 text-sm text-gray-600">{children}</p>;

/** One line that leads somewhere: a text, and smaller lines below it. */
function Line({ href, text, details }: { href: string; text: string; details: ReactNode[] }) {
  return (
    <li>
      <Link href={href} className={clsx('block px-4 py-2 text-sm hover:bg-gray-50 focus:bg-gray-50', FOCUS)}>
        <span className="block truncate font-medium text-gray-900">{text}</span>
        {details.map((detail, index) => (
          <span key={index} className="mt-0.5 block truncate text-gray-600">{detail}</span>
        ))}
      </Link>
    </li>
  );
}

export function ComingUp({ posts }: { posts: Dashboard['comingUp'] }) {
  const { format } = useTimeZone();
  return (
    <HomePart title="Coming up" link={{ href: '/dashboard/calendar', label: 'Open calendar' }}>
      {posts.length === 0 && <Note>Nothing is planned. Create a post and choose when it is published.</Note>}
      <ul>
        {posts.map(({ id, caption, dueAt, platforms }) => (
          <Line
            key={id}
            href={`/dashboard/content/${id}`}
            text={caption ?? 'No caption'}
            details={[`${format(dueAt, 'dayTime')} · ${namesOf(platforms)}`]}
          />
        ))}
      </ul>
    </HomePart>
  );
}

/** For example "Views 128 · Reactions 9". A number that was not reported is never shown as zero. */
function numbersOf(platform: Platform, readings: Array<{ name: string; value: number }>): string {
  if (readings.length === 0) return 'no numbers yet';
  return DASHBOARD_METRICS[platform]
    .map((name) => {
      const label = POST_METRICS[platform].find((metric) => metric.name === name)!.label;
      const value = readings.find((reading) => reading.name === name)?.value;
      return value === undefined ? `${label} not available` : `${label} ${value.toLocaleString('en-US')}`;
    })
    .join(' · ');
}

export function LatestPosts({ posts }: { posts: Dashboard['latestPosts'] }) {
  const { format } = useTimeZone();
  return (
    <HomePart title="Latest posts" link={{ href: '/dashboard/analytics', label: 'Open analytics' }}>
      <ul>
        {posts.map(({ id, caption, publications }) => {
          const last = publications.map(({ publishedAt }) => publishedAt ?? '').sort().at(-1);
          return (
            <Line
              key={id}
              href={`/dashboard/content/${id}`}
              text={caption ?? 'No caption'}
              details={[
                ...(last ? [`Published ${format(last, 'shortDateTime')}`] : []),
                ...publications.map(({ platform, readings }) => `${PLATFORM_NAMES[platform]}: ${numbersOf(platform, readings)}`),
              ]}
            />
          );
        })}
      </ul>
    </HomePart>
  );
}

export function OpenComments({ comments, hasMore }: { comments: Dashboard['comments']; hasMore: boolean }) {
  const { format } = useTimeZone();
  return (
    <HomePart title="Comments without an answer" link={{ href: '/dashboard/comments', label: 'All comments' }}>
      {comments.length === 0 && <Note>No comments are waiting for an answer.</Note>}
      <ul>
        {comments.map(({ id, contentId, platform, authorName, message, postedAt, caption }) => (
          <Line
            key={id}
            href={`/dashboard/content/${contentId}#${commentsAnchor(platform)}`}
            text={message || 'Sticker, photo or other comment without text'}
            details={[
              [authorName ?? 'Name not shared', PLATFORM_NAMES[platform], postedAt && format(postedAt, 'shortDateTime')]
                .filter(Boolean)
                .join(' · '),
              `On: ${caption ?? 'No caption'}`,
            ]}
          />
        ))}
      </ul>
      {hasMore && <Note>There are more. These are the newest.</Note>}
      <p className="px-4 pb-2 text-xs text-gray-500">
        From posts of the last 30 days. New comments are read every hour on a post&apos;s first day, and at least once a day
        after that.
      </p>
    </HomePart>
  );
}

export function LatestDrafts({ drafts }: { drafts: Dashboard['drafts'] }) {
  const { format } = useTimeZone();
  if (drafts.length === 0) return null;
  return (
    <HomePart title="Drafts" link={{ href: '/dashboard/content', label: 'All content' }}>
      <ul>
        {drafts.map(({ id, caption, updatedAt }) => (
          <Line
            key={id}
            href={`/dashboard/content/${id}`}
            text={caption ?? 'No caption'}
            details={[`Changed ${format(updatedAt, 'shortDateTime')}`]}
          />
        ))}
      </ul>
    </HomePart>
  );
}

function stateOf({ status, capabilities }: SocialAccount): { label: string; color: string } {
  if (status !== 'connected') return { label: 'Needs reconnecting', color: 'text-red-700' };
  if (capabilities?.publish === false) return { label: 'Cannot publish', color: 'text-yellow-800' };
  return { label: 'Connected', color: 'text-green-700' };
}

export function AccountStates({ accounts }: { accounts: SocialAccount[] }) {
  const inUse = accounts.filter(({ status }) => status !== 'disconnected');
  return (
    <HomePart title="Accounts" link={{ href: '/dashboard/accounts', label: 'Manage' }}>
      {inUse.length === 0 && <Note>No account is connected yet.</Note>}
      <ul>
        {inUse.map((account) => {
          const { label, color } = stateOf(account);
          return (
            <li key={account.id} className="flex items-baseline justify-between gap-3 px-4 py-2 text-sm">
              <span className="min-w-0 truncate text-gray-900">
                <span className="font-medium">{account.accountName}</span> · {PLATFORM_NAMES[account.platform]}
              </span>
              <span className={clsx('flex-shrink-0 font-medium', color)}>{label}</span>
            </li>
          );
        })}
      </ul>
    </HomePart>
  );
}

/** For a workspace that has not published anything. A step is done when it really happened. */
export function FirstSteps({ isConnected, dashboard }: { isConnected: boolean; dashboard: Dashboard }) {
  const { hasPosts, drafts, comingUp } = dashboard;
  const [planned] = comingUp;
  const next = planned ?? drafts[0];
  const steps = [
    { text: 'Connect an account', detail: 'A Facebook Page or an Instagram account.', href: '/dashboard/accounts', isDone: isConnected },
    { text: 'Create a post', detail: 'A picture or video, a caption, or both.', href: '/dashboard/content/new', isDone: hasPosts },
    {
      text: 'Publish it',
      detail: planned ? 'It is planned, and goes out at its time.' : 'Now, or at a time you choose.',
      href: next ? `/dashboard/content/${next.id}` : '/dashboard/content',
      isDone: false,
    },
  ];
  return (
    <HomePart title="First steps">
      <ol>
        {steps.map(({ text, detail, href, isDone }, index) => (
          <li key={text}>
            <Link href={href} className={clsx('flex items-start gap-3 px-4 py-2 text-sm hover:bg-gray-50 focus:bg-gray-50', FOCUS)}>
              <span
                aria-hidden
                className={clsx(
                  'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  isDone ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'
                )}
              >
                {isDone ? '✓' : index + 1}
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-gray-900">
                  {text}
                  {isDone && <span className="font-normal text-green-700"> · Done</span>}
                </span>
                <span className="block text-gray-600">{detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </HomePart>
  );
}
