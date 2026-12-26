import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContentDetailPage from '@/app/dashboard/content/[id]/page';
import NewContentPage from '@/app/dashboard/content/new/page';
import type { Content, Media } from '@/types/api';

/** The browser parts that a simulated browser lacks. The real ones are checked in a real browser. */
const picture = vi.hoisted(() => ({ loadPicture: vi.fn(), drawFit: vi.fn(), toJpeg: vi.fn() }));
vi.mock('@/lib/image/picture', () => picture);
import { dates, ID, renderScreen, stubApi, stubUploads } from './support';

const router = { push: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, useParams: () => ({ id: 'c'.repeat(24) }) }));

beforeEach(() => {
  router.push.mockClear();
  URL.createObjectURL = vi.fn(() => 'blob:chosen');
  URL.revokeObjectURL = vi.fn();
  picture.loadPicture.mockReset().mockResolvedValue({ naturalWidth: 8192, naturalHeight: 4096 });
  picture.drawFit.mockReset();
  picture.toJpeg.mockReset().mockImplementation(async (_canvas, name: string) => new File(['jpeg'], name, { type: 'image/jpeg' }));
});
afterEach(cleanup);

const draft = (caption: string | null = 'Fresh bread'): Content => ({
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption, status: 'draft', scheduledAt: null, ...dates,
});
const image: Media = {
  id: ID.other, workspace: ID.workspace, content: ID.content, uploadedBy: ID.user, type: 'image', url: 'https://res.cloudinary.com/x/bread.jpg',
  publicId: 'p', fileName: 'bread.jpg', mimeType: 'image/jpeg', size: 1000, width: 1080, height: 1080, instagram: null, video: null, ...dates,
};
const stored = { status: 201, body: { data: image } };
const failed = { status: 502, body: { error: { code: 'EXTERNAL_SERVICE_ERROR', message: 'The picture service did not answer.' } } };
const START = {
  jpeg: [0xff, 0xd8, 0xff, 0xe0], png: [0x89, 0x50, 0x4e, 0x47], gif: [0x47, 0x49, 0x46, 0x38], webp: [...'RIFF....WEBP'].map((letter) => letter.charCodeAt(0)),
  heic: [...'....ftypheic'].map((letter) => letter.charCodeAt(0)), mp4: [...'....ftypisom'].map((letter) => letter.charCodeAt(0)), text: [0x68, 0x69],
};
/** A file with a name and type that may be wrong, and the first bytes of what it really is. */
const file = (name = 'bread.jpg', type = 'image/jpeg', really: keyof typeof START = 'jpeg') =>
  new File([new Uint8Array(START[really])], name, { type });
const pick = (...files: File[]) => fireEvent.change(screen.getByLabelText('Add image or video'), { target: { files } });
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
    expect(screen.getByText(/Add an image or a video, or write a caption/)).toBeTruthy();
    await write('Only text');
    expect(save.disabled).toBe(false);
    await userEvent.clear(screen.getByLabelText('Caption'));
    expect(save.disabled).toBe(true);
    pick(file());
    await screen.findByAltText('The chosen image');
    await press('Save and continue');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(POST_PAGE));
    expect(uploads).toHaveLength(1);
  });

  it('keeps the text when the image fails, and trying again makes no second post', async () => {
    const sent = stubApi({ createContent: { data: draft() }, updateContent: { data: draft() }, listMedia: { data: [] } });
    const uploads = stubUploads((attempt) => (attempt === 1 ? failed : stored));
    renderScreen(<NewContentPage />);
    pick(file());
    await screen.findByAltText('The chosen image');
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
    await screen.findByAltText('The chosen image');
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
    await screen.findByAltText('The chosen image');
    await press('Save and continue');
    expect((await screen.findByRole('alert')).textContent).toMatch(/The post was not saved.*No connection/);
    expect(screen.queryByRole('link', { name: /Continue without/ })).toBeNull();
    expect(uploads).toHaveLength(0);
  });

  it('explains files that cannot be used, and lets the image be removed or dropped in', async () => {
    renderScreen(<NewContentPage />);
    picture.loadPicture.mockRejectedValue(new Error('cannot decode'));
    for (const [chosen, reason] of [
      [[file('a.jpg', 'image/jpeg', 'mp4')], /could not be read as a video/],
      [[file('a.jpg', 'image/jpeg', 'text')], /could not be opened as a picture.*JPEG, PNG or GIF/],
      [[file('photo.jpg', 'image/jpeg', 'heic')], /iPhone photo \(HEIC\).*Save it as JPEG/],
      [[file('a.jpg'), file('b.jpg')], /A post can have only one/],
    ] as const) {
      pick(...chosen);
      await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(reason));
      expect(screen.queryByAltText('The chosen image')).toBeNull();
    }
    pick(file());
    await screen.findByText('bread.jpg');
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Remove image');
    expect(screen.queryByText('bread.jpg')).toBeNull();
    fireEvent.drop(screen.getByText(/drop a file here/), { dataTransfer: { files: [file('dropped.png', 'image/png', 'png')] } });
    expect(await screen.findByText('dropped.png')).toBeTruthy();
  });
});

describe('A picture that is not what its name says', () => {
  const upload = async (chosen: File) => {
    stubApi({ createContent: { data: draft() } });
    cleanup();
    const uploads = stubUploads(() => stored);
    renderScreen(<NewContentPage />);
    pick(chosen);
    await screen.findByAltText('The chosen image');
    const note = screen.queryByText(/changed to a JPEG/);
    await press('Save and continue');
    await waitFor(() => expect(uploads).toHaveLength(1));
    return { name: uploads[0], isConverted: !!note };
  };

  it('is sent as what it is, if it can be published', async () => {
    // A PNG saved as .jpg, which the server used to refuse
    expect(await upload(file('praise.jpg', 'image/jpeg', 'png'))).toEqual({ name: 'praise.png', isConverted: false });
    expect(picture.toJpeg).not.toHaveBeenCalled();
  });

  it('becomes a JPEG if its format cannot be published, not larger than needed', async () => {
    expect(await upload(file('praise.jpg', 'image/jpeg', 'webp'))).toEqual({ name: 'praise.jpg', isConverted: true });
    expect(picture.drawFit.mock.calls[0][2]).toEqual({
      width: 4096, height: 2048, source: { x: 0, y: 0, width: 8192, height: 4096 }, target: { x: 0, y: 0, width: 4096, height: 2048 },
    });
  });

  it('is made smaller if it is too large, except a GIF, which would stop moving', async () => {
    const large = (chosen: File) => Object.defineProperty(chosen, 'size', { value: 12 * 1024 * 1024 });
    expect(await upload(large(file('phone.jpg')))).toEqual({ name: 'phone.jpg', isConverted: true });
    expect(await upload(large(file('shot.png', 'image/png', 'png')))).toEqual({ name: 'shot.jpg', isConverted: true });
    cleanup();
    renderScreen(<NewContentPage />);
    pick(large(file('fun.gif', 'image/gif', 'gif')));
    expect((await screen.findByRole('alert')).textContent).toMatch(/GIF is larger than 10 MB/);
  });

  it('is changed on the page of a post as well', async () => {
    let media: Media[] = [];
    stubApi({ getContent: { data: draft() }, listMedia: () => ({ data: media }), listPublications: { data: [] } });
    const uploads = stubUploads(() => { media = [image]; return stored; });
    renderScreen(<ContentDetailPage />);
    await screen.findByLabelText('Add image or video');
    pick(file('praise.jpg', 'image/jpeg', 'webp'));
    expect(await screen.findByText('bread.jpg')).toBeTruthy();
    expect(uploads).toEqual(['praise.jpg']);
    expect(picture.toJpeg).toHaveBeenCalledTimes(1);
  });

  it('cannot be left out by saving while it is prepared', async () => {
    let finish = () => {};
    picture.loadPicture.mockReturnValue(new Promise((resolve) => { finish = () => resolve({ naturalWidth: 10, naturalHeight: 10 }); }));
    renderScreen(<NewContentPage />);
    await write('Text');
    pick(file('a.webp', 'image/webp', 'webp'));
    expect(await screen.findByText('Preparing the file…')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save and continue' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    finish();
    await waitFor(() => expect(save.disabled).toBe(false));
    expect(screen.getByText('a.jpg')).toBeTruthy();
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
    await screen.findByLabelText('Add image or video');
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
    expect(screen.queryByLabelText('Add image or video'), 'a post has one file').toBeNull();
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
    await screen.findByLabelText('Add image or video');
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
