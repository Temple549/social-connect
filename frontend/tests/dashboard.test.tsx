import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContentDetailPage from '@/app/dashboard/content/[id]/page';
import DashboardPage from '@/app/dashboard/page';
import { DashboardHeader } from '@/components/features/DashboardHeader';
import type { Comment, Dashboard, Notification, Publication, SocialAccount } from '@/types/api';
import { authResult, DATE, dates, ID, renderScreen, stubApi } from './support';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard', useParams: () => ({ id: ID.content }), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); window.location.hash = ''; });

const NOTHING: Dashboard = { comingUp: [], latestPosts: [], comments: [], moreComments: false, drafts: [], hasPosts: false };
const FULL: Dashboard = {
  comingUp: [{ id: ID.other, caption: 'Weekend offer', dueAt: '2027-01-12T08:00:00.000Z', platforms: ['facebook', 'instagram'] }],
  latestPosts: [
    {
      id: ID.content, caption: 'Merry Christmas',
      publications: [
        { platform: 'facebook', publishedAt: '2026-12-24T09:00:00.000Z', readings: [{ name: 'post_media_view', value: 12_800 }, { name: 'post_reactions_by_type_total', value: 0 }] },
        { platform: 'instagram', publishedAt: '2026-12-24T09:05:00.000Z', readings: [{ name: 'views', value: 84 }] },
      ],
    },
    { id: ID.other, caption: null, publications: [{ platform: 'facebook', publishedAt: null, readings: [] }] },
  ],
  comments: [
    { id: ID.user, contentId: ID.content, platform: 'instagram', authorName: 'ada', message: 'Do you deliver?', postedAt: '2026-12-24T10:00:00.000Z', caption: 'Merry Christmas' },
    { id: ID.publication, contentId: ID.other, platform: 'facebook', authorName: null, message: '', postedAt: null, caption: null },
  ],
  moreComments: true,
  drafts: [{ id: ID.workspace, caption: null, updatedAt: DATE }],
  hasPosts: true,
};
const account = (changes: Partial<SocialAccount> = {}): SocialAccount => ({
  id: ID.facebook, platform: 'facebook', platformAccountId: '1', accountName: 'Mama Bakes', pageId: '1', status: 'connected', tokenExpiresAt: null,
  dataAccessExpiresAt: null, lastCheckedAt: null, capabilities: null, missingPermissions: [], ...dates, ...changes,
});
const failed: Notification = {
  id: 'a', kind: 'post_failed', at: '2027-01-12T08:00:00.000Z', isNew: true, platforms: ['facebook'], accountName: null,
  contentId: ID.content, caption: 'New price list', reason: 'Meta rejected the post.', endsAt: null, waitingPosts: null,
};
const nothingNew = { needsYou: [], published: [], newCount: 0, complete: true };
const lagos = { data: { ...authResult().workspace, timeZone: 'Africa/Lagos' } };
const fail = (message: string) => () => { throw new Error(message); };

function show(home: Parameters<typeof stubApi>[0]['getDashboard'], accounts: Parameters<typeof stubApi>[0]['listSocialAccounts'] = { data: [account()] }, extra = {}) {
  const sent = stubApi({ getWorkspace: lagos, getNotifications: { data: nothingNew }, getDashboard: home, listSocialAccounts: accounts, ...extra });
  renderScreen(<DashboardPage />);
  return sent;
}
const part = async (title: string) => within(await screen.findByRole('region', { name: title }));
/** Not before the part is loaded: its placeholder has the same name, but no links. */
const linksIn = async (title: string) => {
  await waitFor(() => expect(within(screen.getByRole('region', { name: title })).getAllByRole('link').length).toBeGreaterThan(0));
  return (await part(title)).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);
};
const parts = () => screen.getAllByRole('region').map((region) => within(region).getAllByRole('heading')[0].textContent);

describe('The home page', () => {
  it('shows what is next, how the latest posts did, and what waits', async () => {
    show({ data: FULL });
    await screen.findByText('Weekend offer');
    expect(parts()).toEqual(['Coming up', 'Latest posts', 'Comments without an answer', 'Drafts', 'Accounts']);
    expect(await screen.findByText('Times are Lagos time.')).toBeTruthy();
    expect(await linksIn('Coming up')).toEqual([
      ['Open calendar', '/dashboard/calendar'],
      ['Weekend offerTue, Jan 12, 9:00 AM · Facebook and Instagram', `/dashboard/content/${ID.other}`],
    ]);
    expect(await linksIn('Drafts')).toEqual([
      ['All content', '/dashboard/content'], ['No captionChanged Dec 1, 11:00 AM', `/dashboard/content/${ID.workspace}`],
    ]);
    expect(screen.getByRole('link', { name: 'Create post' }).getAttribute('href')).toBe('/dashboard/content/new');
  });

  it('shows a reported zero as zero and a missing number as missing, and adds nothing up', async () => {
    show({ data: FULL });
    const [, first, second] = await linksIn('Latest posts');
    expect(first[0]).toBe('Merry ChristmasPublished Dec 24, 10:05 AMFacebook: Views 12,800 · Reactions 0Instagram: Views 84 · Likes not available');
    expect(second[0]).toBe('No captionFacebook: no numbers yet');
  });

  it('leads from a comment to the same comment, on the right platform', async () => {
    show({ data: FULL });
    expect(await linksIn('Comments without an answer')).toEqual([
      ['All comments', '/dashboard/comments'],
      ['Do you deliver?ada · Instagram · Dec 24, 11:00 AMOn: Merry Christmas', `/dashboard/content/${ID.content}#comments-instagram`],
      ['Sticker, photo or other comment without textName not shared · FacebookOn: No caption', `/dashboard/content/${ID.other}#comments-facebook`],
    ]);
    expect((await part('Comments without an answer')).getByText(/There are more/)).toBeTruthy();
    cleanup();
    show({ data: { ...FULL, comments: [], moreComments: false } });
    await screen.findByText('No comments are waiting for an answer.');
    const empty = await part('Comments without an answer');
    expect(empty.queryByText(/There are more/)).toBeNull();
  });

  it('says in words how each account is', async () => {
    const can = (publish: boolean) => ({ publish, comments: true, insights: true });
    show({ data: FULL }, { data: [
      account({ capabilities: can(true) }), account({ id: ID.instagram, platform: 'instagram', accountName: 'mama.bakes', status: 'expired' }),
      account({ id: ID.other, accountName: 'Second', capabilities: can(false) }), account({ id: ID.user, accountName: 'Gone', status: 'disconnected' }),
    ] });
    await screen.findByText('mama.bakes');
    expect((await part('Accounts')).getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      'Mama Bakes · FacebookConnected', 'mama.bakes · InstagramNeeds reconnecting', 'Second · FacebookCannot publish',
    ]);
  });

  it('shows what needs the user in the same words as the bell', async () => {
    const sent = stubApi({
      getWorkspace: lagos, getDashboard: { data: FULL }, listSocialAccounts: { data: [] },
      getNotifications: { data: { ...nothingNew, needsYou: [failed], newCount: 1 } }, markNotificationsSeen: { data: { ...nothingNew, needsYou: [{ ...failed, isNew: false }] } },
    });
    renderScreen(<><DashboardHeader user={null} workspace={null} onLogout={vi.fn()} /><DashboardPage /></>);
    const onPage = (await part('Needs you')).getByRole('link').textContent;
    expect(onPage).toMatch(/Not published to Facebook.*New price list.*Meta rejected the post\./);
    await userEvent.click(screen.getByRole('button', { name: 'Notifications, 1 new' }));
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Notifications' })).getByRole('link').textContent).toBe(onPage));
    expect(sent.filter(({ name }) => name === 'getNotifications')).toHaveLength(1);
  });
});

describe('A new user', () => {
  const steps = async () => (await part('First steps')).getAllByRole('listitem').map((step) => /Done/.test(step.textContent!));
  const lastLink = async () => (await part('First steps')).getAllByRole('link').at(-1)!.getAttribute('href');

  it('is led through three steps, each done when it really happened', async () => {
    show({ data: NOTHING }, { data: [] });
    await screen.findByText('Connect an account');
    expect(await steps()).toEqual([false, false, false]);
    expect(parts()).toEqual(['First steps', 'Coming up', 'Accounts']);
    expect((await part('Coming up')).getByText(/Nothing is planned/)).toBeTruthy();
    expect((await part('Accounts')).getByText('No account is connected yet.')).toBeTruthy();
    cleanup();

    show({ data: NOTHING }, { data: [account({ status: 'expired' })] });
    await screen.findByText('Connect an account');
    expect(await steps()).toEqual([false, false, false]);
    cleanup();

    show({ data: { ...NOTHING, hasPosts: true, drafts: FULL.drafts } });
    await screen.findByText('Connect an account');
    expect(await steps()).toEqual([true, true, false]);
    expect(await lastLink()).toBe(`/dashboard/content/${ID.workspace}`);
    cleanup();

    show({ data: { ...NOTHING, hasPosts: true, comingUp: FULL.comingUp } });
    expect(await screen.findByText('It is planned, and goes out at its time.')).toBeTruthy();
    expect(await lastLink()).toBe(`/dashboard/content/${ID.other}`);
  });

  it('is not sent back to the first steps after publishing', async () => {
    show({ data: { ...FULL, comingUp: [], drafts: [] } }, { data: [] });
    await screen.findByText('Merry Christmas');
    expect(parts()).toEqual(['Coming up', 'Latest posts', 'Comments without an answer', 'Accounts']);
  });
});

describe('When something cannot be loaded', () => {
  it('keeps the parts that can, and tries again', async () => {
    let isBroken = true;
    show(() => (isBroken ? fail('The server could not be reached.')() : { data: FULL }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Your posts and comments could not be loaded/);
    expect(await screen.findByText('Mama Bakes')).toBeTruthy();
    isBroken = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Weekend offer')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not guess the first steps without knowing the accounts', async () => {
    show({ data: NOTHING }, fail('The server could not be reached.'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your accounts could not be loaded/);
    expect(await screen.findByText(/Nothing is planned/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'First steps' })).toBeNull();
  });

  it('keeps what it knew, and says that it may be old', async () => {
    let isBroken = false;
    show(() => (isBroken ? fail('The server could not be reached.')() : { data: FULL }));
    await screen.findByText('Weekend offer');
    isBroken = true;
    window.dispatchEvent(new Event('visibilitychange'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your posts and comments may be out of date/);
    expect(screen.getByText('Weekend offer')).toBeTruthy();
  });

  it('holds the place of each part while it loads', async () => {
    let answer!: () => void;
    const waiting = new Promise<void>((resolve) => { answer = resolve; });
    stubApi({ getWorkspace: lagos, getNotifications: { data: nothingNew }, getDashboard: { data: FULL }, listSocialAccounts: { data: [account()] } });
    const quick = fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (String(input).endsWith('/dashboard')) await waiting;
      return quick(input, init);
    }));
    renderScreen(<DashboardPage />);
    expect(screen.getByRole('status').textContent).toBe('Loading your dashboard');
    expect(await screen.findByText('Mama Bakes')).toBeTruthy();
    expect(parts()).toEqual(['Coming up', 'Latest posts', 'Comments without an answer', 'Accounts']);
    answer();
    expect(await screen.findByText('Weekend offer')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('The page of a post', () => {
  const publication = (platform: 'facebook' | 'instagram', status: Publication['status']): Publication => ({
    id: platform === 'facebook' ? ID.publication : ID.other, workspace: ID.workspace, content: ID.content, socialAccount: ID[platform], platform, status, attempts: 1,
    platformPostId: status === 'published' ? '1' : null, platformUrl: null, publishedAt: status === 'published' ? DATE : null, lastAttemptAt: DATE, nextAttemptAt: null, error: null, ...dates,
  });
  const comment = (platform: 'facebook' | 'instagram'): Comment => ({
    id: ID.user, workspace: ID.workspace, content: ID.content, publication: ID.publication, socialAccount: ID[platform], platform, platformCommentId: '1', parentComment: null,
    authorName: 'Ada', message: `Hello from ${platform}`, canReply: true, postedAt: DATE, ...dates, replies: [],
  });
  const open = (status: 'published' | 'failed' | 'scheduled', publications: Publication[]) => {
    const sent = stubApi({
      getWorkspace: lagos, listMedia: { data: [] }, listPublications: { data: publications }, listSocialAccounts: { data: [account()] },
      getContent: { data: { id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: 'Post', status, scheduledAt: DATE, ...dates } },
      listComments: ({ url }) => ({ data: [comment(url.searchParams.get('platform') as 'facebook')], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }),
      getContentInsights: { data: [] },
    });
    renderScreen(<ContentDetailPage />);
    return sent;
  };

  it('opens at the comments of the platform in the link, once', async () => {
    window.location.hash = '#comments-instagram';
    open('published', [publication('facebook', 'published'), publication('instagram', 'published')]);
    expect(await screen.findByText('Hello from instagram')).toBeTruthy();
    const section = screen.getByRole('region', { name: 'Comments' });
    await waitFor(() => expect(document.activeElement).toBe(section));
    const jump = vi.mocked(Element.prototype.scrollIntoView);
    expect(jump).toHaveBeenCalledTimes(1);

    const tabs = within(section);
    await userEvent.click(tabs.getByRole('button', { name: /Facebook/ }));
    expect(await screen.findByText('Hello from facebook')).toBeTruthy();
    await userEvent.click(tabs.getByRole('button', { name: /Instagram/ }));
    expect(await screen.findByText('Hello from instagram')).toBeTruthy();
    expect(jump).toHaveBeenCalledTimes(1);
  });

  it('does not jump without such a link', async () => {
    open('published', [publication('facebook', 'published')]);
    expect(await screen.findByText('Hello from facebook')).toBeTruthy();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('shows the comments although the other platform failed, and none before anything is public', async () => {
    open('failed', [publication('facebook', 'published'), publication('instagram', 'failed')]);
    expect(await screen.findByText('Hello from facebook')).toBeTruthy();
    cleanup();
    const sent = open('scheduled', [publication('facebook', 'pending')]);
    await waitFor(() => expect(sent.some(({ name }) => name === 'listPublications')).toBe(true));
    await screen.findAllByText(/Scheduled/);
    expect(sent.some(({ name }) => name === 'listComments' || name === 'getContentInsights')).toBe(false);
    expect(screen.queryByRole('region', { name: 'Comments' })).toBeNull();
  });
});
