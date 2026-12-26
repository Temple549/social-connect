import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContentDetailPage from '@/app/dashboard/content/[id]/page';
import VerifyEmailPage from '@/app/auth/verify-email/page';
import { DashboardHeader } from '@/components/features/DashboardHeader';
import { PublicationStatus } from '@/components/features/PublicationStatus';
import { PublishModal } from '@/components/features/PublishModal';
import type { Content, Publication, SocialAccount } from '@/types/api';
import { DATE, dates, ID, renderScreen, stubApi } from './support';

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useParams: () => ({ id: 'c'.repeat(24) }),
  usePathname: () => '/dashboard/content',
  useSearchParams: () => new URLSearchParams(),
}));
beforeEach(() => router.push.mockClear());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const post = (status: Content['status']): Content => ({
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: 'Hello', status, scheduledAt: DATE, ...dates,
});
const publication = (changes: Partial<Publication>): Publication => ({
  id: ID.publication, workspace: ID.workspace, content: ID.content, socialAccount: ID.facebook, platform: 'facebook',
  status: 'pending', attempts: 1, platformPostId: null, asReel: false, platformUrl: null, publishedAt: null, lastAttemptAt: null, nextAttemptAt: null, error: null, ...dates, ...changes,
});
const account = (platform: 'facebook' | 'instagram'): SocialAccount => ({
  id: ID[platform], platform, platformAccountId: 'm', accountName: `My ${platform}`, pageId: 'p', status: 'connected',
  tokenExpiresAt: null, dataAccessExpiresAt: null, lastCheckedAt: null, capabilities: null, missingPermissions: [], ...dates,
});
const failed = publication({ status: 'failed', error: { message: 'Meta rejected the post.', code: 'REJECTED_BY_META' } });

describe('A post', () => {
  it('that failed shows why, and can be edited, rescheduled and deleted', async () => {
    vi.stubGlobal('confirm', () => true);
    const sent = stubApi({
      getContent: { data: post('failed') }, listPublications: { data: [failed] }, listMedia: { data: [] },
      listSocialAccounts: { data: [account('facebook')] }, deleteContent: { data: { message: 'Post deleted.' } },
    });
    renderScreen(<ContentDetailPage />);
    expect(await screen.findByText('Meta rejected the post.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reschedule' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard/content'));
    expect(sent.some(({ name }) => name === 'deleteContent')).toBe(true);
  });

  it('is not deleted without confirmation', async () => {
    vi.stubGlobal('confirm', () => false);
    const sent = stubApi({ getContent: { data: post('failed') }, listPublications: { data: [failed] }, listMedia: { data: [] } });
    renderScreen(<ContentDetailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(sent.some(({ name }) => name === 'deleteContent')).toBe(false);
  });

  it('that is on its way or public offers none of these', async () => {
    for (const status of ['queued', 'publishing', 'needs_review'] as const) {
      stubApi({ getContent: { data: post(status) }, listPublications: { data: [publication({ status })] }, listMedia: { data: [] } });
      renderScreen(<ContentDetailPage />);
      expect(await screen.findByText('Publication Status')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Edit|schedule|Delete/i })).toBeNull();
      cleanup();
    }
  });

  it('that is waiting can be cancelled, and says so when it is too late', async () => {
    const sent = stubApi({
      getContent: { data: post('scheduled') }, listPublications: { data: [publication({})] }, listMedia: { data: [] },
      unscheduleContent: { data: { ...post('draft'), scheduledAt: null } },
    });
    renderScreen(<ContentDetailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel schedule' }));
    await waitFor(() => expect(sent.some(({ name }) => name === 'unscheduleContent')).toBe(true));
    cleanup();

    stubApi({ getContent: { data: post('queued') }, listPublications: { data: [publication({ status: 'queued' })] }, listMedia: { data: [] } });
    renderScreen(<ContentDetailPage />);
    expect(await screen.findByRole('button', { name: 'Cancel publishing' })).toBeTruthy();
  });

  it('links to the platform only when the address is known', async () => {
    const url = 'https://www.instagram.com/p/AbC123/';
    stubApi({ listPublications: { data: [
      publication({ status: 'published', platform: 'instagram', platformPostId: '178', platformUrl: url }),
      publication({ id: ID.other, status: 'published', platformPostId: '179' }),
    ] } });
    renderScreen(<PublicationStatus contentId={ID.content} />);
    const links = await screen.findAllByRole('link', { name: /View Post/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([url]);
  });

  it('shows a link that arrives just after publishing, without a reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const fresh = publication({ status: 'published', platform: 'instagram', platformPostId: '178', publishedAt: new Date().toISOString() });
      stubApi({ listPublications: { data: [fresh] } });
      renderScreen(<PublicationStatus contentId={ID.content} />);
      await screen.findByText('Published');
      expect(screen.queryByRole('link')).toBeNull();
      stubApi({ listPublications: { data: [{ ...fresh, platformUrl: 'https://www.instagram.com/p/AbC123/' }] } });
      await vi.advanceTimersByTimeAsync(10_500);
      expect(await screen.findByRole('link', { name: /View Post/ })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes to one chosen account per platform, and only where publishing is allowed', async () => {
    const second = { ...account('facebook'), id: ID.other, accountName: 'Second page' };
    const blocked = { ...account('instagram'), capabilities: { publish: false, comments: true, insights: true } };
    const sent = stubApi({
      listSocialAccounts: { data: [account('facebook'), second, blocked] }, listPublications: { data: [] },
      getContent: { data: post('draft') }, listMedia: { data: [] }, scheduleContent: { data: post('queued') },
    });
    renderScreen(<PublishModal contentId={ID.content} onClose={vi.fn()} onSuccess={vi.fn()} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: /My facebook/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Second page/ }));
    expect((screen.getByRole('checkbox', { name: /My facebook/ }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: /My instagram/ }) as HTMLInputElement).disabled).toBe(true);
    await userEvent.click(screen.getAllByRole('button', { name: 'Publish Now' }).at(-1)!);
    await waitFor(() => expect(sent.find(({ name }) => name === 'scheduleContent')?.body).toEqual({
      scheduledAt: 'now', targets: [{ platform: 'facebook', socialAccountId: ID.other }],
    }));
  });

  it('is rescheduled only where it is not published yet', async () => {
    stubApi({
      listSocialAccounts: { data: [account('facebook'), account('instagram')] },
      listPublications: { data: [publication({ status: 'published' }), publication({ id: ID.other, platform: 'instagram', status: 'failed' })] },
      getContent: { data: post('failed') }, listMedia: { data: [] },
    });
    renderScreen(<PublishModal contentId={ID.content} onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(await screen.findByRole('checkbox', { name: /My instagram/ })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /My facebook/ })).toBeNull();
  });

  it('with an unknown outcome asks the user what they see', async () => {
    const sent = stubApi({
      listPublications: { data: [publication({ status: 'needs_review', error: { message: 'We could not confirm this.', code: 'OUTCOME_UNKNOWN' } })] },
      resolvePublication: { data: publication({ status: 'published' }) },
    });
    renderScreen(<PublicationStatus contentId={ID.content} />);
    expect(await screen.findByText('We could not confirm this.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'It was published' }));
    await waitFor(() => expect(sent.find(({ name }) => name === 'resolvePublication')?.body).toEqual({ outcome: 'published' }));
  });

  it('waiting for a retry says when and why', async () => {
    stubApi({ listPublications: { data: [publication({ status: 'queued', nextAttemptAt: DATE, error: { message: 'Meta is limiting requests. Trying again automatically.', code: 'RATE_LIMITED' } })] } });
    renderScreen(<PublicationStatus contentId={ID.content} />);
    expect(await screen.findByText(/Trying again automatically/)).toBeTruthy();
    expect(screen.getByText(/Next attempt/)).toBeTruthy();
    expect(screen.getByText('Tried 1 time')).toBeTruthy();
  });
});

describe('Email verification', () => {
  const open = (query: string) => window.history.replaceState(null, '', `/auth/verify-email${query}`);
  const refuse = (status: number, code: string, message: string) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code, message } }), { status })));

  it('verifies only when the button is pressed, and hides the token', async () => {
    open('?token=secret');
    const sent = stubApi({ verifyEmail: { data: { message: 'ok', email: 'a@example.test' } } });
    renderScreen(<VerifyEmailPage />);
    const button = await screen.findByRole('button', { name: 'Verify email address' });
    expect(sent).toHaveLength(0);
    expect(window.location.search).toBe('');
    await userEvent.click(button);
    expect(await screen.findByText('Email verified')).toBeTruthy();
    expect(sent[0].body).toEqual({ token: 'secret' });
  });

  it('explains an expired or used link and sends a new one', async () => {
    open('?token=old');
    refuse(401, 'AUTHENTICATION_ERROR', 'Invalid or expired verification token.');
    renderScreen(<VerifyEmailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Verify email address' }));
    expect(await screen.findByText('This link does not work')).toBeTruthy();
    stubApi({ resendVerification: { data: { message: 'ok' } } });
    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }));
    expect(await screen.findByText('Check your inbox')).toBeTruthy();
  });

  it('keeps the link usable after a server problem', async () => {
    open('?token=good');
    refuse(500, 'INTERNAL_SERVER_ERROR', 'Internal server error.');
    renderScreen(<VerifyEmailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Verify email address' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Verify email address' })).toBeTruthy();
  });

  it('handles a link without a token', async () => {
    open('');
    renderScreen(<VerifyEmailPage />);
    expect(await screen.findByText('This link does not work')).toBeTruthy();
  });
});

it('the header marks the current section', () => {
  renderScreen(<DashboardHeader user={null} workspace={null} onLogout={vi.fn()} />);
  expect(screen.getByRole('link', { name: 'Content' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBeNull();
});
