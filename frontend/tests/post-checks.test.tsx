import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ContentDetailPage from '@/app/dashboard/content/[id]/page';
import { MediaUpload } from '@/components/features/MediaUpload';
import { PublishModal } from '@/components/features/PublishModal';
import type { Content, Media, Publication, SocialAccount } from '@/types/api';
import { DATE, dates, ID, renderScreen, stubApi } from './support';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: 'c'.repeat(24) }),
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const post = (changes: Partial<Content> = {}): Content => ({
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: 'Fresh bread', status: 'draft', scheduledAt: null, ...dates, ...changes,
});
const image = (changes: Partial<Media> = {}): Media => ({
  id: ID.other, workspace: ID.workspace, content: ID.content, uploadedBy: ID.user, type: 'image', url: 'https://res.cloudinary.com/x/a.jpg',
  publicId: 'a', fileName: 'bread.jpg', mimeType: 'image/jpeg', size: 1_000, width: 1080, height: 1080, instagram: null, ...dates, ...changes,
});
const account = (platform: SocialAccount['platform']): SocialAccount => ({
  id: ID[platform], platform, platformAccountId: 'm', accountName: `My ${platform}`, pageId: 'p', status: 'connected',
  tokenExpiresAt: null, dataAccessExpiresAt: null, lastCheckedAt: null, capabilities: null, missingPermissions: [], ...dates,
});
const publication = (platform: SocialAccount['platform'], status: Publication['status']): Publication => ({
  id: platform === 'facebook' ? ID.publication : ID.user, workspace: ID.workspace, content: ID.content, socialAccount: ID[platform], platform, status, attempts: 1,
  platformPostId: null, platformUrl: null, publishedAt: null, lastAttemptAt: null, nextAttemptAt: null, error: null, ...dates,
});

function openWindow(content: Content, media: Media[]) {
  const sent = stubApi({
    getContent: { data: content }, listMedia: { data: media }, listPublications: { data: [] },
    listSocialAccounts: { data: [account('facebook'), account('instagram')] }, scheduleContent: { data: post({ status: 'queued' }) },
  });
  renderScreen(<PublishModal contentId={ID.content} onClose={vi.fn()} onSuccess={vi.fn()} />);
  return sent;
}
const choose = async (name: RegExp) => userEvent.click(await screen.findByRole('checkbox', { name }));
const publishButton = () => screen.getAllByRole('button', { name: 'Publish Now' }).at(-1) as HTMLButtonElement;

describe('The publish window', () => {
  it('previews the post for each chosen account', async () => {
    openWindow(post(), [image()]);
    await choose(/My facebook/);
    await choose(/My instagram/);
    for (const name of ['Facebook', 'Instagram']) {
      const preview = within(screen.getByRole('figure', { name: `${name} preview` }));
      expect(preview.getByText(`My ${name.toLowerCase()}`)).toBeTruthy();
      expect(preview.getByText('Fresh bread')).toBeTruthy();
      expect(preview.getByRole('img').getAttribute('src')).toBe('https://res.cloudinary.com/x/a.jpg');
      expect(preview.getByText(/Approximate/)).toBeTruthy();
    }
    expect(publishButton().disabled).toBe(false);
  });

  it('does not let a post go where it does not fit, and continues without that account', async () => {
    const sent = openWindow(post(), [image({ mimeType: 'image/png' })]);
    await choose(/My facebook/);
    expect(publishButton().disabled).toBe(false);
    await choose(/My instagram/);
    expect(screen.getByText(/Instagram accepts only JPEG images/)).toBeTruthy();
    expect(screen.getByText('Fix this:')).toBeTruthy();
    expect(publishButton().disabled).toBe(true);
    fireEvent.click(publishButton());
    expect(sent.some(({ name }) => name === 'scheduleContent')).toBe(false);

    await choose(/My instagram/);
    await userEvent.click(publishButton());
    await waitFor(() => expect(sent.find(({ name }) => name === 'scheduleContent')?.body).toEqual({
      scheduledAt: 'now', targets: [{ platform: 'facebook', socialAccountId: ID.facebook }],
    }));
  });

  it('shows a warning without stopping', async () => {
    openWindow(post(), [image({ width: null, height: null })]);
    await choose(/My instagram/);
    expect(screen.getByText('Note:')).toBeTruthy();
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
    expect(publishButton().disabled).toBe(false);
  });

  it('shows text as text, never as HTML', async () => {
    openWindow(post({ caption: '<img src=x onerror=alert(1)>' }), []);
    await choose(/My facebook/);
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows the reasons of the server beside the account when it disagrees', async () => {
    const replies: Record<string, unknown> = {
      '/publications': { data: [] }, '/media': { data: [image()] }, '/social-accounts/meta': { data: [account('instagram')] },
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        const issue = { platform: 'instagram', code: 'IMAGE_REQUIRED', severity: 'stop', message: 'Instagram needs an image. Add a JPEG.' };
        return new Response(JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: issue.message, data: { issues: [issue] } } }), { status: 400 });
      }
      const path = Object.keys(replies).find((end) => url.endsWith(end));
      return new Response(JSON.stringify(path ? replies[path] : { data: post() }));
    }));
    renderScreen(<PublishModal contentId={ID.content} onClose={vi.fn()} onSuccess={vi.fn()} />);
    await choose(/My instagram/);
    await userEvent.click(publishButton());
    expect(await screen.findByText('Instagram needs an image. Add a JPEG.')).toBeTruthy();
    expect(publishButton().disabled).toBe(true);
  });

  it('stays closed to publishing while the post cannot be checked', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/media')) return new Response(JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Down' } }), { status: 503 });
      if (url.endsWith('/publications')) return new Response(JSON.stringify({ data: [] }));
      return new Response(JSON.stringify({ data: url.endsWith('/social-accounts/meta') ? [account('facebook')] : post() }));
    }));
    renderScreen(<PublishModal contentId={ID.content} onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(await screen.findByText(/so it cannot be checked/)).toBeTruthy();
    expect(publishButton().disabled).toBe(true);
  });
});

describe('The post page', () => {
  it('says what each platform still needs', async () => {
    stubApi({ getContent: { data: post() }, listMedia: { data: [] }, listPublications: { data: [] } });
    renderScreen(<ContentDetailPage />);
    const readiness = within(await screen.findByRole('region', { name: 'Ready to publish?' }));
    expect(readiness.getByText('Facebook: ready')).toBeTruthy();
    expect(readiness.getByText('Instagram: not ready')).toBeTruthy();
    expect(readiness.getByText(/Instagram needs an image/)).toBeTruthy();
  });

  it('asks only about the platform a post is not on yet', async () => {
    stubApi({
      getContent: { data: post({ status: 'failed' }) }, listMedia: { data: [image()] },
      listPublications: { data: [publication('facebook', 'published'), publication('instagram', 'failed')] },
    });
    renderScreen(<ContentDetailPage />);
    const readiness = within(await screen.findByRole('region', { name: 'Ready to publish?' }));
    expect(readiness.getByText('Instagram: ready')).toBeTruthy();
    expect(readiness.queryByText(/Facebook/)).toBeNull();
  });

  it('offers to remove the image only while the post can be changed', async () => {
    for (const [status, removable] of [['draft', true], ['failed', true], ['scheduled', false], ['queued', false], ['needs_review', false]] as const) {
      stubApi({ getContent: { data: post({ status, scheduledAt: DATE }) }, listMedia: { data: [image()] }, listPublications: { data: [] } });
      renderScreen(<ContentDetailPage />);
      expect(await screen.findByText('bread.jpg')).toBeTruthy();
      expect(!!screen.queryByRole('button', { name: 'Remove' }), status).toBe(removable);
      expect(!!screen.queryByLabelText('Upload an image'), status).toBe(removable);
      cleanup();
    }
  });
});

describe('Choosing a file', () => {
  it('accepts what can be published and explains the rest', async () => {
    renderScreen(<MediaUpload contentId={ID.content} />);
    const input = screen.getByLabelText('Upload an image') as HTMLInputElement;
    expect(input.accept).toBe('image/jpeg,image/png,image/gif');
    const pick = (type: string) => fireEvent.change(input, { target: { files: [new File(['x'], 'file', { type })] } });
    pick('video/mp4');
    expect(screen.getByText(/Videos cannot be published yet/)).toBeTruthy();
    pick('image/webp');
    expect(screen.getByText(/choose a JPEG, PNG or GIF/)).toBeTruthy();
    pick('image/png');
    expect(await screen.findByRole('button', { name: 'Upload' })).toBeTruthy();
    expect(screen.queryByText(/cannot be published/)).toBeNull();
  });
});
