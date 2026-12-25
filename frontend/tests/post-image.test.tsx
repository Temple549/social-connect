import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContentDetailPage from '@/app/dashboard/content/[id]/page';
import NewContentPage from '@/app/dashboard/content/new/page';
import type { Content, Media } from '@/types/api';
import { dates, ID, renderScreen, stubApi, stubUploads } from './support';

const router = { push: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, useParams: () => ({ id: 'c'.repeat(24) }) }));

beforeEach(() => {
  router.push.mockClear();
  URL.createObjectURL = vi.fn(() => 'blob:chosen');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const draft = (caption: string | null = 'Fresh bread'): Content => ({
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption, status: 'draft', scheduledAt: null, ...dates,
});
const image: Media = {
  id: ID.other, workspace: ID.workspace, content: ID.content, uploadedBy: ID.user, type: 'image', url: 'https://res.cloudinary.com/x/bread.jpg',
  publicId: 'p', fileName: 'bread.jpg', mimeType: 'image/jpeg', size: 1000, width: 1080, height: 1080, instagram: null, ...dates,
};
const stored = { status: 201, body: { data: image } };
const failed = { status: 502, body: { error: { code: 'EXTERNAL_SERVICE_ERROR', message: 'The picture service did not answer.' } } };
const file = (name = 'bread.jpg', type = 'image/jpeg') => new File(['x'], name, { type });
const pick = (...files: File[]) => fireEvent.change(screen.getByLabelText('Add image'), { target: { files } });
const write = (text: string) => userEvent.type(screen.getByLabelText('Caption'), text);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const names = (sent: ReturnType<typeof stubApi>) => sent.map(({ name }) => name).filter((name) => name !== 'getWorkspace');
const POST_PAGE = `/dashboard/content/${ID.content}`;

describe('Creating a post', () => {
  it('takes an image and a caption on one page, with one press', async () => {
    const sent = stubApi({ createContent: { data: draft() } });
    const uploads = stubUploads(() => stored);
    renderScreen(<NewContentPage />);
    pick(file());
    expect((await screen.findByAltText('The chosen image')).getAttribute('src')).toBe('blob:chosen');
    await write('  Fresh bread ');
    await press('Save and continue');
    await waitFor(() => expect(router.push).toHaveBeenCalledExactlyOnceWith(POST_PAGE));
    expect(names(sent)).toEqual(['createContent']);
    expect(sent[0].body).toEqual({ caption: 'Fresh bread' });
    expect(uploads).toEqual(['bread.jpg']);
  });

  it('needs an image or a caption, but not both', async () => {
    stubApi({ createContent: { data: draft(null) } });
    const uploads = stubUploads(() => stored);
    renderScreen(<NewContentPage />);
    const save = screen.getByRole('button', { name: 'Save and continue' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.getByText(/Add an image or write a caption/)).toBeTruthy();
    await write('Only text');
    expect(save.disabled).toBe(false);
    await userEvent.clear(screen.getByLabelText('Caption'));
    expect(save.disabled).toBe(true);
    pick(file());
    await press('Save and continue');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(POST_PAGE));
    expect(uploads).toHaveLength(1);
  });

  it('keeps the text when the image fails, and trying again makes no second post', async () => {
    const sent = stubApi({ createContent: { data: draft() }, updateContent: { data: draft() }, listMedia: { data: [] } });
    const uploads = stubUploads((attempt) => (attempt === 1 ? failed : stored));
    renderScreen(<NewContentPage />);
    pick(file());
    await write('Fresh bread');
    await press('Save and continue');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Your text is saved, but the image was not uploaded.*picture service did not answer/);
    expect(screen.getByRole('link', { name: 'Continue without the image' }).getAttribute('href')).toBe(POST_PAGE);
    expect(router.push).not.toHaveBeenCalled();

    await write(' today');
    await press('Try again');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(POST_PAGE));
    expect(names(sent)).toEqual(['createContent', 'updateContent', 'listMedia']);
    expect(sent.find(({ name }) => name === 'updateContent')?.body).toEqual({ caption: 'Fresh bread today' });
    expect(uploads).toHaveLength(2);
  });

  it('does not send the image twice when only the answer was lost', async () => {
    stubApi({ createContent: { data: draft() }, listMedia: { data: [image] } });
    const uploads = stubUploads(() => 'lost');
    renderScreen(<NewContentPage />);
    pick(file());
    await press('Save and continue');
    await press(await screen.findByRole('alert').then(() => 'Try again'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(POST_PAGE));
    expect(uploads).toHaveLength(1);
  });

  it('says so when nothing was saved', async () => {
    stubApi({ createContent: () => { throw new Error('No connection'); } });
    const uploads = stubUploads(() => stored);
    renderScreen(<NewContentPage />);
    pick(file());
    await press('Save and continue');
    expect((await screen.findByRole('alert')).textContent).toMatch(/The post was not saved.*No connection/);
    expect(screen.queryByRole('link', { name: /Continue without/ })).toBeNull();
    expect(uploads).toHaveLength(0);
  });

  it('explains files that cannot be used, and lets the image be removed or dropped in', async () => {
    renderScreen(<NewContentPage />);
    expect((screen.getByLabelText('Add image') as HTMLInputElement).accept).toBe('image/jpeg,image/png,image/gif');
    for (const [chosen, reason] of [
      [[file('a.mp4', 'video/mp4')], /Videos cannot be published yet/],
      [[file('a.webp', 'image/webp')], /choose a JPEG, PNG or GIF/],
      [[file('a.jpg'), file('b.jpg')], /A post can have only one/],
    ] as const) {
      pick(...chosen);
      expect(screen.getByRole('alert').textContent).toMatch(reason);
      expect(screen.queryByAltText('The chosen image')).toBeNull();
    }
    pick(file());
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Remove image');
    expect(screen.queryByText('bread.jpg')).toBeNull();
    fireEvent.drop(screen.getByText(/drop a picture here/), { dataTransfer: { files: [file('dropped.png', 'image/png')] } });
    expect(screen.getByText('dropped.png')).toBeTruthy();
  });
});

describe('The image on the page of a post', () => {
  const open = (media: () => Media[]) =>
    stubApi({ getContent: { data: draft() }, listMedia: () => ({ data: media() }), listPublications: { data: [] } });

  it('uploads as soon as it is chosen, and the post cannot go out before it has arrived', async () => {
    let media: Media[] = [];
    let arrive = () => {};
    open(() => media);
    const uploads = stubUploads(() => new Promise((resolve) => { arrive = () => { media = [image]; resolve(stored); }; }));
    renderScreen(<ContentDetailPage />);
    await screen.findByLabelText('Add image');
    const schedule = () => screen.getByRole('button', { name: 'Publish or schedule' }) as HTMLButtonElement;
    expect(schedule().disabled).toBe(false);
    pick(file());
    await waitFor(() => expect(uploads).toEqual(['bread.jpg']));
    expect((await screen.findByRole('progressbar')).getAttribute('aria-valuenow')).toBe('40');
    expect(schedule().disabled).toBe(true);
    arrive();
    await waitFor(() => expect(schedule().disabled).toBe(false));
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(await screen.findByText('bread.jpg')).toBeTruthy();
    expect(screen.queryByLabelText('Add image'), 'a post has one image').toBeNull();
  });

  it('that failed is not forgotten: try again, or choose another', async () => {
    let media: Media[] = [];
    open(() => media);
    const uploads = stubUploads((attempt) => {
      if (attempt < 3) return failed;
      media = [image];
      return stored;
    });
    renderScreen(<ContentDetailPage />);
    await screen.findByLabelText('Add image');
    pick(file('first.jpg'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/The image was not uploaded/);
    await press('Try Again');
    await waitFor(() => expect(uploads).toEqual(['first.jpg', 'first.jpg']));
    await press(await screen.findByRole('button', { name: 'Choose another' }).then(() => 'Choose another'));
    pick(file('second.jpg'));
    expect(await screen.findByText('bread.jpg')).toBeTruthy();
    expect(uploads).toEqual(['first.jpg', 'first.jpg', 'second.jpg']);
  });
});
