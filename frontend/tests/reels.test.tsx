import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicationStatus } from '@/components/features/PublicationStatus';
import { PublishModal } from '@/components/features/PublishModal';
import type { Content, Media, Publication, SocialAccount } from '@/types/api';
import { DATE, dates, ID, renderScreen, stubApi } from './support';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const content: Content = {
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: 'Party', status: 'draft', scheduledAt: null, ...dates,
};
const video = (changes: Partial<Media> = {}, facts: Partial<NonNullable<Media['video']>> = {}): Media => ({
  id: ID.other, workspace: ID.workspace, content: ID.content, uploadedBy: ID.user, type: 'video', url: 'https://res.cloudinary.com/x/party.mp4',
  publicId: 'p', fileName: 'party.mp4', mimeType: 'video/mp4', size: 2_000_000, width: 1080, height: 1920, instagram: null,
  video: { duration: 12, videoCodec: 'h264', audioCodec: 'aac', frameRate: 30, ...facts }, ...dates, ...changes,
});
const account = (platform: 'facebook' | 'instagram'): SocialAccount => ({
  id: ID[platform], platform, platformAccountId: 'm', accountName: `My ${platform}`, pageId: 'p', status: 'connected',
  tokenExpiresAt: null, dataAccessExpiresAt: null, lastCheckedAt: null, capabilities: null, missingPermissions: [], ...dates,
});
const publication = (changes: Partial<Publication>): Publication => ({
  id: ID.publication, workspace: ID.workspace, content: ID.content, socialAccount: ID.facebook, platform: 'facebook', asReel: false, status: 'failed',
  attempts: 1, platformPostId: null, platformUrl: null, publishedAt: null, lastAttemptAt: null, nextAttemptAt: null, error: null, ...dates, ...changes,
});

async function openWindow(media: Media[], publications: Publication[] = [], refusal?: { code: string; message: string }) {
  const sent = stubApi({
    getContent: { data: content }, listMedia: { data: media }, listPublications: { data: publications },
    listSocialAccounts: { data: [account('facebook'), account('instagram')] },
    scheduleContent: { data: { ...content, status: 'queued', scheduledAt: DATE } },
  });
  if (refusal) {
    const answer = global.fetch;
    const issues = [{ platform: 'facebook', severity: 'stop', ...refusal }];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? new Response(JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: refusal.message, data: { issues } } }), { status: 400 })
        : answer(url, init)
    ));
  }
  renderScreen(<PublishModal contentId={ID.content} onClose={vi.fn()} onSuccess={vi.fn()} />);
  await userEvent.click(await screen.findByRole('checkbox', { name: /Facebook/ }));
  const publish = () => screen.getAllByRole('button', { name: 'Publish Now' }).at(-1) as HTMLButtonElement;
  const targets = () => (sent.find(({ name }) => name === 'scheduleContent')?.body as { targets: unknown } | undefined)?.targets;
  return { sent, publish, targets };
}
const choice = (name: 'Video' | 'Reel') => screen.getByRole('radio', { name: new RegExp(`^${name}`) }) as HTMLInputElement;

describe('A video for Facebook', () => {
  it('goes out as a normal video unless a Reel is chosen', async () => {
    const { publish, targets } = await openWindow([video()]);
    expect([choice('Video').checked, choice('Reel').checked]).toEqual([true, false]);
    await userEvent.click(publish());
    await waitFor(() => expect(targets()).toEqual([{ platform: 'facebook', socialAccountId: ID.facebook }]));
  });

  it('goes out as a Reel when that is chosen, and Instagram is not concerned', async () => {
    const { publish, targets } = await openWindow([video()]);
    await userEvent.click(screen.getByRole('checkbox', { name: /Instagram/ }));
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    const preview = within(screen.getByRole('figure', { name: 'Facebook preview' }));
    expect(preview.queryByText(/as a Reel/)).toBeNull();
    await userEvent.click(choice('Reel'));
    expect(preview.getByText(/Facebook shows it as a Reel/)).toBeTruthy();
    await userEvent.click(publish());
    await waitFor(() =>
      expect(targets()).toEqual([
        { platform: 'facebook', socialAccountId: ID.facebook, asReel: true },
        { platform: 'instagram', socialAccountId: ID.instagram },
      ])
    );
  });

  it('that is too long for a Reel says so at once, and can still go out as a video', async () => {
    const { publish } = await openWindow([video({}, { duration: 125 })]);
    expect(publish().disabled).toBe(false);
    await userEvent.click(choice('Reel'));
    expect(screen.getByText(/at most 90 seconds. This one lasts 2:05. Choose “Video” instead/)).toBeTruthy();
    expect(publish().disabled).toBe(true);
    await userEvent.click(choice('Video'));
    expect(screen.queryByText(/at most 90 seconds/)).toBeNull();
    expect(publish().disabled).toBe(false);
  });

  it('that failed as a Reel is offered as a Reel again, and the choice can be changed', async () => {
    const { publish, targets } = await openWindow([video()], [publication({ asReel: true })]);
    expect(choice('Reel').checked).toBe(true);
    await userEvent.click(choice('Video'));
    expect(choice('Video').checked).toBe(true);
    await userEvent.click(publish());
    await waitFor(() => expect(targets()).toEqual([{ platform: 'facebook', socialAccountId: ID.facebook }]));
  });

  it('that the server refuses as a Reel can be sent as a video after all', async () => {
    const { publish } = await openWindow([video()], [], { code: 'VIDEO_TOO_SMALL', message: 'Too few pixels, says the server.' });
    await userEvent.click(choice('Reel'));
    await userEvent.click(publish());
    expect(await screen.findByText('Too few pixels, says the server.')).toBeTruthy();
    expect(publish().disabled).toBe(true);
    await userEvent.click(choice('Video'));
    expect(screen.queryByText('Too few pixels, says the server.')).toBeNull();
    expect(publish().disabled).toBe(false);
  });
});

describe('Other posts', () => {
  it('have no such choice, even if an earlier attempt was a Reel', async () => {
    const image = video({ type: 'image', url: 'https://res.cloudinary.com/x/a.jpg', mimeType: 'image/jpeg', video: null });
    for (const media of [[], [image]]) {
      const { publish, targets } = await openWindow(media, [publication({ asReel: true })]);
      expect(screen.queryAllByRole('radio')).toHaveLength(0);
      await userEvent.click(publish());
      await waitFor(() => expect(targets()).toEqual([{ platform: 'facebook', socialAccountId: ID.facebook }]));
      cleanup();
    }
  });
});

it('The result names the Reel', async () => {
  stubApi({
    listPublications: {
      data: [publication({ asReel: true, status: 'published', publishedAt: DATE }), publication({ id: ID.other, platform: 'instagram', status: 'published', publishedAt: DATE })],
    },
  });
  renderScreen(<PublicationStatus contentId={ID.content} />);
  expect(await screen.findByText('Facebook Reel')).toBeTruthy();
  expect(screen.getByText('Instagram')).toBeTruthy();
});
