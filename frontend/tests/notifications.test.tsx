import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardHeader } from '@/components/features/DashboardHeader';
import type { Notification, Notifications } from '@/types/api';
import { authResult, ID, renderScreen, stubApi } from './support';

vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard' }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const line = (changes: Partial<Notification>): Notification => ({
  id: 'a', kind: 'post_failed', at: '2027-01-12T08:00:00.000Z', isNew: true, platforms: ['facebook'], accountName: null,
  contentId: ID.content, caption: 'Weekend offer', reason: null, endsAt: null, waitingPosts: null, ...changes,
});
const account = (changes: Partial<Notification>) =>
  line({ id: 'b', kind: 'account_ended', contentId: null, caption: null, accountName: 'Mama Bakes', waitingPosts: 0, ...changes });
const bell = (needsYou: Notification[] = [], published: Notification[] = [], complete = true): Notifications => ({
  needsYou, published, complete, newCount: [...needsYou, ...published].filter(({ isNew }) => isNew).length,
});
const seen = ({ needsYou, published, complete }: Notifications) => {
  const old = (lines: Notification[]) => lines.map((entry) => ({ ...entry, isNew: false }));
  return bell(old(needsYou), old(published), complete);
};

/** The header of every page, with a server that remembers what was seen. */
function show(start: Notifications, extra: Parameters<typeof stubApi>[0] = {}) {
  let state = start;
  const sent = stubApi({
    getWorkspace: { data: { ...authResult().workspace, timeZone: 'Africa/Lagos' } },
    getNotifications: () => ({ data: state }),
    markNotificationsSeen: () => ({ data: (state = seen(state)) }),
    ...extra,
  });
  renderScreen(<DashboardHeader user={null} workspace={null} onLogout={vi.fn()} />);
  const marks = () => sent.filter(({ name }) => name === 'markNotificationsSeen').map(({ body }) => (body as { upTo: string }).upTo);
  return { sent, marks, change: (next: Notifications) => { state = next; } };
}
const button = (name: string | RegExp = /^Notifications/) => screen.getByRole('button', { name });
const list = () => within(screen.getByRole('region', { name: 'Notifications' }));

describe('The bell', () => {
  it('says how much is new, and stays quiet when nothing is', async () => {
    show(bell([line({})], [line({ id: 'c', kind: 'post_published' })]));
    expect(await screen.findByRole('button', { name: 'Notifications, 2 new' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('1 new thing needs you');
    cleanup();
    show(seen(bell([line({})])));
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(button('Notifications').textContent).toBe('');
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('lists what needs the user first, each line leading to where it is solved', async () => {
    show(bell(
      [
        line({ reason: 'Meta rejected the post.' }),
        line({ id: 'd', kind: 'post_unclear', platforms: ['instagram'], caption: null }),
        account({ waitingPosts: 3 }),
        account({ id: 'e', kind: 'account_ending', accountName: 'mama.bakes', platforms: ['instagram'], endsAt: '2027-01-14T23:30:00.000Z', waitingPosts: 1 }),
      ],
      [line({ id: 'c', kind: 'post_published', platforms: ['facebook', 'instagram'] })]
    ));
    await userEvent.click(await screen.findByRole('button', { name: /5 new/ }));
    expect(list().getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['Needs you', 'Published']);
    const links = list().getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/dashboard/content/${ID.content}`, `/dashboard/content/${ID.content}`, '/dashboard/accounts', '/dashboard/accounts', `/dashboard/content/${ID.content}`,
    ]);
    const texts = links.map((link) => link.textContent);
    expect(texts[0]).toMatch(/Not published to Facebook.*Jan 12, 9:00 AM.*Weekend offer.*Meta rejected the post\./);
    expect(texts[1]).toMatch(/Did this post appear on Instagram\?.*No caption/);
    expect(texts[2]).toMatch(/Reconnect Mama Bakes.*The connection to Facebook ended\. 3 posts are waiting for it\./);
    expect(texts[3]).toMatch(/Access to mama\.bakes ends on Jan 15, 2027.*1 post is waiting for it\./);
    expect(texts[4]).toMatch(/Published to Facebook and Instagram/);
  });

  it('counts as seen only what was shown, and keeps it marked while the list is open', async () => {
    const first = bell([line({ at: '2027-01-12T08:00:00.000Z' })], [line({ id: 'c', kind: 'post_published', at: '2027-01-12T09:30:00.000Z' })]);
    const { marks, change } = show(first);
    await userEvent.click(await screen.findByRole('button', { name: /2 new/ }));
    await waitFor(() => expect(marks()).toEqual(['2027-01-12T09:30:00.000Z']));
    await screen.findByRole('button', { name: 'Notifications' });
    expect(list().getAllByText(/^New/)).toHaveLength(2);

    // Something arrives while it is open
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const later = line({ id: 'f', caption: 'Later', at: '2027-01-12T10:00:00.000Z' });
    change(bell([later, ...seen(first).needsYou], seen(first).published));
    cleanup();
    const again = show(bell([later, ...seen(first).needsYou], seen(first).published));
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await screen.findByRole('button', { name: /1 new/ }));
    await waitFor(() => expect(again.marks()).toEqual(['2027-01-12T10:00:00.000Z']));
    again.change(bell([line({ id: 'g', caption: 'While open', at: '2027-01-12T11:00:00.000Z' }), ...seen(bell([later])).needsYou]));
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    await waitFor(() => expect(again.marks()).toEqual(['2027-01-12T10:00:00.000Z', '2027-01-12T11:00:00.000Z']));
    expect(list().getAllByText(/^New/)).toHaveLength(2);
    // Closing ends the marks
    fireEvent.click(button());
    fireEvent.click(button());
    expect(list().queryByText(/^New/)).toBeNull();
  });

  it('works by keyboard, closes with Escape and gives the focus back', async () => {
    show(bell([line({})]));
    await screen.findByRole('button', { name: /1 new/ });
    const user = userEvent.setup();
    button().focus();
    await user.keyboard('{Enter}');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    await user.tab();
    expect(document.activeElement).toBe(list().getByRole('link'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.activeElement).toBe(button());
    await user.click(button());
    await user.click(screen.getByText('Social Connect'));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('closes when a line is followed', async () => {
    show(bell([line({})]));
    await userEvent.click(await screen.findByRole('button', { name: /1 new/ }));
    const link = list().getByRole('link');
    link.addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(link);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('is empty, incomplete or unavailable without disturbing the page', async () => {
    show(bell());
    await userEvent.click(button());
    expect(await list().findByText(/Nothing new/)).toBeTruthy();
    cleanup();
    show(bell([], [line({ kind: 'post_published', isNew: false })], false));
    await userEvent.click(button());
    expect(await list().findByText('Older ones are not shown here.')).toBeTruthy();
    cleanup();

    let works = false;
    const failed = bell([line({ isNew: false })]);
    show(bell(), { getNotifications: () => { if (!works) throw new Error('down'); return { data: failed }; } });
    await userEvent.click(button());
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be loaded/);
    expect(screen.getByRole('button', { name: 'Logout' })).toBeTruthy();
    works = true;
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await list().findByText(/Not published to Facebook/)).toBeTruthy();
  });

  it('stays usable when "seen" cannot be saved, and does not keep trying', async () => {
    const { sent } = show(bell([line({})]), { markNotificationsSeen: () => { throw new Error('down'); } });
    await userEvent.click(await screen.findByRole('button', { name: /1 new/ }));
    await waitFor(() => expect(sent.filter(({ name }) => name === 'markNotificationsSeen')).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent.filter(({ name }) => name === 'markNotificationsSeen')).toHaveLength(1);
    expect(list().getByRole('link')).toBeTruthy();
  });
});
