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
  status: 'pending', attempts: 0, platformPostId: null, platformUrl: null, publishedAt: null, lastAttemptAt: null, nextAttemptAt: null, error: null, ...dates, ...changes,
});
const comment = (changes: Partial<Comment>): Comment => ({
  id: ID.other, workspace: ID.workspace, content: ID.content, publication: ID.publication, socialAccount: ID.facebook, platform: 'facebook',
  platformCommentId: 'c1', parentComment: null, authorName: 'Ada', message: 'Lovely', canReply: true, postedAt: DATE, ...dates, ...changes,
});
const metric = (changes: Partial<Metric>): Metric => ({
  id: ID.other, workspace: ID.workspace, content: ID.content, publication: ID.publication, platform: 'instagram',
  name: 'reach', value: 1200, period: 'lifetime', measuredAt: DATE, ...changes,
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
    expect(sent).toHaveLength(2);
  });
});

describe('Comments', () => {
  it('renders comments with missing details and replies to the right one', async () => {
    const sent = stubApi({
      listComments: {
        data: [comment({}), comment({ id: ID.user, authorName: null, postedAt: null, message: 'Anonymous', canReply: false })],
        pagination: { ...onePage, total: 2 },
      },
      replyToComment: { data: comment({ parentComment: ID.other }) },
    });
    renderScreen(<Comments contentId={ID.content} />);
    expect(await screen.findByText('Lovely')).toBeTruthy();
    expect(screen.getByText('Name not shared')).toBeTruthy();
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
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 'EXTERNAL_SERVICE_ERROR', message: 'Facebook comment retrieval failed.' } }), { status: 502 })
    ));
    renderScreen(<Comments contentId={ID.content} />);
    expect(await screen.findByText('Facebook comment retrieval failed.')).toBeTruthy();
  });
});

describe('Analytics', () => {
  it('shows totals from the newest readings', async () => {
    stubApi({
      listMetrics: {
        data: [metric({}), metric({ value: 1000, measuredAt: '2026-11-01T10:00:00.000Z' }), metric({ name: 'post_new_metric', value: 3 })],
        pagination: { ...onePage, limit: 100, total: 3 },
      },
    });
    renderScreen(<AnalyticsOverview />);
    const card = (await screen.findByText('Total Reach')).parentElement!.parentElement!;
    expect(within(card).getByText('1,200')).toBeTruthy();
    expect(screen.getByText('Total Post new metric')).toBeTruthy();
  });

  it('shows insights for one post', async () => {
    stubApi({ getContentInsights: { data: [metric({ platform: 'facebook', name: 'post_engagements', value: 7 })] } });
    renderScreen(<ContentInsights contentId={ID.content} />);
    expect(await screen.findByText('7')).toBeTruthy();
    expect(screen.getByText('Engagement')).toBeTruthy();
  });

  it('syncs campaigns with our ad account ID, not Meta\'s', async () => {
    const sent = stubApi({
      listAdAccounts: { data: [{ id: ID.other, platform: 'meta', adAccountId: 'act_1', accountName: 'Ads', status: 'connected', tokenExpiresAt: null, ...dates }] },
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
