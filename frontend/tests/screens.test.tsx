import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AccountsPage from '@/app/dashboard/accounts/page';
import ContentListPage from '@/app/dashboard/content/page';
import { AnalyticsOverview } from '@/components/features/AnalyticsOverview';
import { CampaignsList } from '@/components/features/CampaignsList';
import { Comments } from '@/components/features/Comments';
import { ContentInsights } from '@/components/features/ContentInsights';
import { PublicationStatus } from '@/components/features/PublicationStatus';
import { PublishModal } from '@/components/features/PublishModal';
import type { Comment, Content, Metric, Publication, SocialAccount } from '@/types/api';
import { DATE, dates, ID, renderScreen, stubApi } from './support';

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
afterEach(cleanup);

const onePage = { page: 1, limit: 20, total: 1, totalPages: 1 };
const account = (platform: 'facebook' | 'instagram'): SocialAccount => ({
  id: ID[platform], platform, platformAccountId: 'meta-id', accountName: `My ${platform}`,
  pageId: 'page', status: 'connected', tokenExpiresAt: null, dataAccessExpiresAt: null, lastCheckedAt: DATE,
  capabilities: { publish: true, comments: true, insights: true }, missingPermissions: [], ...dates,
});
const content: Content = {
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: null, status: 'draft', scheduledAt: null, ...dates,
};
const publication = (changes: Partial<Publication>): Publication => ({
  id: ID.publication, workspace: ID.workspace, content: ID.content, socialAccount: ID.facebook, platform: 'facebook',
  status: 'pending', attempts: 0, platformPostId: null, asReel: false, platformUrl: null, publishedAt: null, lastAttemptAt: null, nextAttemptAt: null, error: null, ...dates, ...changes,
});
const comment = (changes: Partial<Comment>): Comment => ({
  id: ID.other, workspace: ID.workspace, content: ID.content, publication: ID.publication, socialAccount: ID.facebook, platform: 'facebook',
  platformCommentId: 'c1', parentComment: null, authorName: 'Ada', message: 'Lovely', canReply: true, postedAt: DATE, replies: [], ...dates, ...changes,
});
const metric = (changes: Partial<Metric>): Metric => ({
  id: ID.other, workspace: ID.workspace, content: ID.content, publication: ID.publication, platform: 'instagram',
  name: 'viewers', value: 1200, period: 'lifetime', measuredAt: DATE, ...changes,
});

describe('Accounts', () => {
  it('shows connected accounts', async () => {
    stubApi({ listSocialAccounts: { data: [account('facebook')] } });
    renderScreen(<AccountsPage />);
    expect(await screen.findByText('My facebook')).toBeTruthy();
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect Instagram' })).toBeTruthy();
  });

  it('disconnects using our ID', async () => {
    const sent = stubApi({
      listSocialAccounts: { data: [account('facebook')] },
      disconnectSocialAccount: { data: { message: 'ok' } },
    });
    renderScreen(<AccountsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await waitFor(() =>
      expect(sent.find(({ name }) => name === 'disconnectSocialAccount')?.url.pathname).toMatch(new RegExp(`${ID.facebook}$`))
    );
  });
});

describe('Publishing', () => {
  it('offers connected accounts and publishes now using the server clock', async () => {
    const sent = stubApi({
      listSocialAccounts: { data: [account('facebook'), account('instagram')] },
      getContent: { data: { ...content, caption: 'Hello' } }, listMedia: { data: [] }, listPublications: { data: [] },
      scheduleContent: { data: { ...content, status: 'scheduled', scheduledAt: DATE } },
    });
    const onSuccess = vi.fn();
    renderScreen(<PublishModal contentId={ID.content} onClose={vi.fn()} onSuccess={onSuccess} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: /My facebook/ }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Publish Now' }).at(-1)!);
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(sent.find(({ name }) => name === 'scheduleContent')?.body).toEqual({
      scheduledAt: 'now',
      targets: [{ platform: 'facebook', socialAccountId: ID.facebook }],
    });
  });

  it('shows every publication state, with the failure reason', async () => {
    stubApi({
      listPublications: {
        data: [
          publication({ status: 'publishing', attempts: 1 }),
          publication({ id: ID.other, platform: 'instagram', status: 'failed', attempts: 1, error: { message: 'Provider rejected the publication.', code: null } }),
        ],
      },
    });
    renderScreen(<PublicationStatus contentId={ID.content} />);
    expect(await screen.findByText('Publishing')).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
    expect(screen.getByText('Provider rejected the publication.')).toBeTruthy();
  });

  it('pages through content', async () => {
    const sent = stubApi({
      listContent: ({ url }) => {
        const page = Number(url.searchParams.get('page'));
        return { data: [{ ...content, caption: `Post on page ${page}` }], pagination: { page, limit: 20, total: 21, totalPages: 2 } };
      },
    });
    renderScreen(<ContentListPage />);
    expect(await screen.findByText('Post on page 1')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Post on page 2')).toBeTruthy();
    expect(sent.filter(({ name }) => name === 'listContent')).toHaveLength(2);
  });
});

const publicOn = (...platforms: Array<'facebook' | 'instagram'>) => ({
  data: platforms.map((platform) => publication({ platform, status: 'published' })),
});

describe('Comments', () => {
  it('renders comments with missing details and replies to the right one', async () => {
    const { replies: _none, ...answer } = comment({ id: ID.content, parentComment: ID.other, authorName: 'My page', message: 'You are welcome' });
    const sent = stubApi({
      listPublications: publicOn('facebook'),
      listComments: {
        data: [comment({ replies: [answer] }), comment({ id: ID.user, authorName: null, postedAt: null, message: '', canReply: false })],
        pagination: { ...onePage, total: 2 },
      },
      replyToComment: { data: answer },
    });
    renderScreen(<Comments contentId={ID.content} />);
    expect(await screen.findByText('Lovely')).toBeTruthy();
    expect(screen.getByText('Name not shared')).toBeTruthy();
    expect(screen.getByText('You are welcome')).toBeTruthy();
    expect(screen.getByText(/comment without text/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Reply' })).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    await userEvent.type(screen.getByPlaceholderText('Write a reply...'), 'Thanks');
    await userEvent.click(screen.getByRole('button', { name: 'Post Reply' }));
    await waitFor(() => {
      const reply = sent.find(({ name }) => name === 'replyToComment');
      expect(reply?.url.pathname).toContain(`/comments/${ID.other}/replies`);
      expect(reply?.body).toEqual({ message: 'Thanks' });
    });
  });

  it('shows the message the server sent when loading fails', async () => {
    const publications = JSON.stringify(publicOn('facebook'));
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('/publications')
        ? new Response(publications)
        : new Response(JSON.stringify({ error: { code: 'EXTERNAL_SERVICE_ERROR', message: 'Meta is not available right now.' } }), { status: 502 })
    ));
    renderScreen(<Comments contentId={ID.content} />);
    expect(await screen.findByText('Meta is not available right now.')).toBeTruthy();
  });

  it('opens on the platform the post is on, and reads again after an unconfirmed reply', async () => {
    let reads = 0;
    const list = JSON.stringify({ data: [comment({ platform: 'instagram' })], pagination: onePage });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/publications')) return new Response(JSON.stringify(publicOn('instagram')));
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ error: { code: 'EXTERNAL_SERVICE_ERROR', message: 'Check the platform before you try again.' } }), { status: 502 });
      }
      expect(url).toContain('platform=instagram');
      reads += 1;
      return new Response(list);
    }));
    renderScreen(<Comments contentId={ID.content} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reply' }));
    expect(screen.queryByRole('button', { name: /Facebook/ })).toBeNull();
    await userEvent.type(screen.getByPlaceholderText('Write a reply...'), 'Thanks');
    await userEvent.click(screen.getByRole('button', { name: 'Post Reply' }));
    expect(await screen.findByText('Check the platform before you try again.')).toBeTruthy();
    await waitFor(() => expect(reads).toBe(2));
    expect((screen.getByPlaceholderText('Write a reply...') as HTMLTextAreaElement).value).toBe('Thanks');
  });
});

describe('Analytics', () => {
  it('shows totals per platform, and says which numbers Meta did not report', async () => {
    stubApi({
      getMetricsSummary: { data: [
        { platform: 'facebook', name: 'post_media_view', value: 1200, posts: 3, measuredAt: DATE },
        { platform: 'facebook', name: 'post_clicks', value: 0, posts: 3, measuredAt: DATE },
      ] },
    });
    renderScreen(<AnalyticsOverview />);
    const facebook = within(await screen.findByRole('region', { name: 'Facebook' }));
    expect(facebook.getByText('Views').nextElementSibling?.textContent).toBe('1,200');
    expect(facebook.getByText('Clicks').nextElementSibling?.textContent).toBe('0');
    expect(facebook.getAllByText('Not available')).toHaveLength(2);
    expect(facebook.getByText(/at least 100 likes/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Instagram' })).toBeNull();
  });

  it('shows insights for one post, and lets the user change platform when one has none', async () => {
    stubApi({
      listPublications: publicOn('facebook', 'instagram'),
      getContentInsights: ({ url }) => ({ data: url.searchParams.get('platform') === 'instagram' ? [metric({ value: 7 })] : [] }),
    });
    renderScreen(<ContentInsights contentId={ID.content} />);
    expect(await screen.findAllByText('Not available')).toHaveLength(4);
    await userEvent.click(screen.getByRole('button', { name: /Instagram/ }));
    expect((await screen.findByText('7')).previousElementSibling?.textContent).toContain('Viewers');
  });

  it('shows ad results in the account currency, and asks to connect again after expiry', async () => {
    const ad = { id: ID.other, platform: 'meta' as const, adAccountId: 'act_1', accountName: 'Ads', currency: 'NGN', tokenExpiresAt: null, ...dates };
    stubApi({
      listAdAccounts: { data: [{ ...ad, status: 'connected' }] },
      listCampaigns: { data: [{ id: ID.user, campaignId: 'm1', name: 'Spring', status: 'ACTIVE', objective: null, startTime: null, endTime: null, lastSyncedAt: DATE }], pagination: onePage },
      getCampaignInsights: { data: { campaignId: 'm1', dateStart: DATE, dateStop: DATE, impressions: 0, clicks: null, spend: 1250.5, currency: 'NGN', reach: null } },
    });
    renderScreen(<CampaignsList />);
    await userEvent.click(await screen.findByRole('button', { name: 'View Details' }));
    const spend = (await screen.findByText('Spend')).nextElementSibling?.textContent;
    expect(spend).toMatch(/(NGN|₦)\s?1,250\.50/);
    expect(screen.getByText('Impressions').nextElementSibling?.textContent).toBe('0');
    expect(screen.getAllByText('Not available')).toHaveLength(2);
    cleanup();

    stubApi({ listAdAccounts: { data: [{ ...ad, status: 'expired' }] } });
    renderScreen(<CampaignsList />);
    expect(await screen.findByText('Ad account access has expired')).toBeTruthy();
  });

  it('syncs campaigns with our ad account ID, not Meta\'s', async () => {
    const sent = stubApi({
      listAdAccounts: { data: [{ id: ID.other, platform: 'meta', adAccountId: 'act_1', accountName: 'Ads', currency: null, status: 'connected', tokenExpiresAt: null, ...dates }] },
      listCampaigns: { data: [{ id: ID.user, campaignId: 'm1', name: 'Spring', status: 'ACTIVE', objective: null, startTime: null, endTime: null, lastSyncedAt: DATE }], pagination: onePage },
      syncCampaigns: { data: { message: 'ok', syncedCount: 1 } },
    });
    renderScreen(<CampaignsList />);
    expect(await screen.findByText('Spring')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Sync Campaigns' }));
    expect(await screen.findByText(/synced 1 campaign/)).toBeTruthy();
    expect(sent.find(({ name }) => name === 'syncCampaigns')?.body).toEqual({ adAccountId: ID.other });
  });
});
