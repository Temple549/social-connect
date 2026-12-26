import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContentDetailPage from '@/app/dashboard/content/[id]/page';
import NewContentPage from '@/app/dashboard/content/new/page';
import { PublicationStatus } from '@/components/features/PublicationStatus';
import { uploadSettings, uploadVideo } from '@/lib/api/video';
import { readMp4, type Mp4File } from '@/lib/contracts';
import { moveIndexFirst } from '@/lib/video/index-first';
import { prepareVideo } from '@/lib/video/prepare';
import type { Content, Media, Publication } from '@/types/api';
import { authResult, DATE, dates, ID, renderScreen, stubApi } from './support';
import { hevcVideo, longBox, madeVideo, phoneVideo } from './video-files';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useParams: () => ({ id: ID.content }), useRouter: () => router }));

const settings = { ...uploadSettings };
beforeEach(() => {
  Object.assign(uploadSettings, { partBytes: 700_000, waitsMs: [1, 1, 1] });
  for (const mock of Object.values(router)) mock.mockClear();
  Object.assign(URL, { createObjectURL: () => 'blob:chosen', revokeObjectURL: () => undefined });
});
afterEach(() => { cleanup(); Object.assign(uploadSettings, settings); });

const fileOf = (content: Buffer, name = 'party.mp4', type = 'video/mp4') => new File([new Uint8Array(content)], name, { type });
const bytesOf = async (file: Blob) => Buffer.from(await file.arrayBuffer());
const look = async (file: File): Promise<Mp4File> =>
  (await readMp4(file.size, async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer())))!;

const CLOUD = 'https://api.cloudinary.com/v1_1/x/video/upload';
const permission = (changes = {}) => ({
  data: { uploadId: ID.publication, url: CLOUD, fields: { public_id: 'a/b', signature: 's' }, expiresAt: new Date(Date.now() + 7_200_000).toISOString(), ...changes },
});
const video: Media = {
  id: ID.other, workspace: ID.workspace, content: ID.content, uploadedBy: ID.user, type: 'video', url: 'https://res.cloudinary.com/x/party.mp4', publicId: 'a/b', fileName: 'party.mp4',
  mimeType: 'video/mp4', size: 2_071_105, width: 1080, height: 1920, instagram: null, video: { duration: 65.4, videoCodec: 'h264', audioCodec: 'aac', frameRate: 30 }, ...dates,
};
const draft = (changes: Partial<Content> = {}): Content => ({
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: 'Party', status: 'draft', scheduledAt: null, ...dates, ...changes,
});

/** Cloudinary. `answer` gets the number of the request, and says a status or that nothing came back. */
function stubCloudinary(answer: (request: number) => number | 'lost' | 'hangs' = () => 200) {
  const parts: Array<{ range: string; upload: string; fields: string[]; bytes: Promise<Buffer> }> = [];
  vi.stubGlobal('XMLHttpRequest', class extends EventTarget {
    upload = new EventTarget();
    status = 0;
    private headers: Record<string, string> = {};
    open(method: string, url: string) { expect([method, url]).toEqual(['POST', CLOUD]); }
    setRequestHeader(name: string, value: string) { this.headers[name] = value; }
    abort() { this.dispatchEvent(new Event('abort')); }
    async send(form: FormData) {
      parts.push({
        range: this.headers['Content-Range'], upload: this.headers['X-Unique-Upload-Id'],
        fields: [...form.keys()], bytes: bytesOf(form.get('file') as File),
      });
      const reply = answer(parts.length);
      this.upload.dispatchEvent(new ProgressEvent('progress', { loaded: 350_000, total: 700_000 }));
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (reply === 'hangs') return;
      if (reply === 'lost') { this.dispatchEvent(new Event('error')); return; }
      this.status = reply;
      this.dispatchEvent(new Event('load'));
    }
  });
  return parts;
}
/** What arrived, if every part is used once. */
const joined = async (parts: ReturnType<typeof stubCloudinary>) => {
  const last = new Map(parts.map((part) => [part.range, part]));
  return Buffer.concat(await Promise.all([...last.values()].map(({ bytes }) => bytes)));
};
const names = (sent: Array<{ name: string }>) => sent.map(({ name }) => name);

describe('Moving the index to the front', () => {
  it('keeps every piece of picture and sound at the address the index names', async () => {
    for (const original of [phoneVideo(), hevcVideo()]) {
      const found = await look(fileOf(original));
      // Give every place in the file a value of its own, so that a wrong address is noticed
      const pictures = found.boxes.find(({ type }) => type === 'mdat')!;
      for (let at = pictures.start + 16; at + 4 <= pictures.start + pictures.size; at += 4) original.writeUInt32BE(at, at);
      const moved = await bytesOf(await moveIndexFirst(fileOf(original), found));
      const after = await look(fileOf(moved));

      expect([after.isIndexFirst, after.width, after.video, moved.length]).toEqual([true, 1080, found.video, original.length]);
      expect(after.boxes.map(({ type }) => type)).toEqual(['ftyp', 'moov', 'uuid', 'mdat']);
      const addressesIn = (file: Buffer) => {
        const addresses: number[] = [];
        for (const [type, width] of [['stco', 4], ['co64', 8]] as const) {
          for (let at = file.indexOf(type); at >= 0; at = file.indexOf(type, at + 1)) {
            const count = file.readUInt32BE(at + 8);
            for (let n = 0; n < count; n += 1) {
              addresses.push(width === 4 ? file.readUInt32BE(at + 12 + n * 4) : Number(file.readBigUInt64BE(at + 12 + n * 8)));
            }
          }
        }
        return addresses;
      };
      const [before, now] = [addressesIn(original), addressesIn(moved)];
      expect(now.length).toBeGreaterThan(5);
      expect(now.map((address) => moved.subarray(address, address + 24).toString('hex'))).toEqual(before.map((address) => original.subarray(address, address + 24).toString('hex')));
    }
  });

  it('leaves a file alone that is right already, and one it would damage', async () => {
    const right = fileOf(madeVideo({ isIndexFirst: true }));
    expect((await prepareVideo(right)).file).toBe(right);
    // Without a size in its header, the index would swallow the whole file at the front
    const open = madeVideo();
    open.writeUInt32BE(0, open.indexOf('moov') - 4);
    const { file } = await prepareVideo(fileOf(open));
    expect((await look(file)).boxes.map(({ type }) => type)).toEqual(['ftyp', 'moov', 'mdat']);
    const long = madeVideo();
    const index = long.indexOf('moov') - 4;
    const { file: other } = await prepareVideo(fileOf(Buffer.concat([long.subarray(0, index), longBox('moov', long.subarray(index + 8))])));
    expect((await look(other)).isIndexFirst).toBe(true);
  });
});

describe('Preparing a video', () => {
  it('corrects name and type, and says what the platforms will say', async () => {
    const noType = await prepareVideo(fileOf(phoneVideo(), 'IMG_1.MOV', ''));
    expect([noType.file.type, noType.file.name, noType.issues]).toEqual(['video/quicktime', 'IMG_1.MOV', []]);
    const short = await prepareVideo(fileOf(madeVideo({ seconds: 2 })));
    expect(short.issues.map(({ platform, code }) => [platform, code])).toEqual([['instagram', 'VIDEO_TOO_SHORT']]);
  });

  it('refuses what neither platform takes, before anything is uploaded', async () => {
    const large = Object.defineProperty(fileOf(phoneVideo()), 'size', { value: 130 * 1024 * 1024 });
    await expect(prepareVideo(large)).rejects.toThrow('This video has 130 MB. At most 100 MB are possible.');
    await expect(prepareVideo(fileOf(Buffer.alloc(500)))).rejects.toThrow(/could not be read as a video/);
    await expect(prepareVideo(fileOf(madeVideo({ seconds: 3_000 })))).rejects.toThrow(/Facebook videos can last at most 40 minutes.*Instagram videos can last at most 15 minutes/);
  });
});

describe('Uploading in parts', () => {
  const start = () => stubApi({ startVideoUpload: permission(), finishVideoUpload: { data: video } });
  const signIn = () => renderScreen(<p />);

  it('sends every byte once, in order, and tells the server at the end', async () => {
    signIn();
    const sent = start();
    const parts = stubCloudinary();
    const percents: number[] = [];
    const file = fileOf(phoneVideo());
    await uploadVideo(ID.content, file, { onProgress: (percent) => percents.push(percent) });
    expect(parts.map(({ range }) => range)).toEqual(['bytes 0-699999/2071105', 'bytes 700000-1399999/2071105', 'bytes 1400000-2071104/2071105']);
    expect(new Set(parts.map(({ upload }) => upload))).toEqual(new Set([ID.publication]));
    expect(parts[0].fields).toEqual(['public_id', 'signature', 'file']);
    expect((await joined(parts)).equals(phoneVideo())).toBe(true);
    expect(names(sent)).toEqual(['startVideoUpload', 'finishVideoUpload']);
    expect(sent[0].body).toEqual({ fileName: 'party.mp4', mimeType: 'video/mp4', size: 2_071_105 });
    expect([percents[0], percents.at(-1)]).toEqual([0, 100]);
    expect(percents).toEqual([...percents].sort((a, b) => a - b));
  });

  it('repeats only the part that was lost, and after a long break goes on where it stopped', async () => {
    signIn();
    const sent = start();
    // Part 2 fails twice and then arrives; part 3 fails as often as it is tried
    const parts = stubCloudinary((request) => ([2, 5, 6, 7].includes(request) ? 'lost' : [3, 8].includes(request) ? 503 : 200));
    const file = fileOf(phoneVideo());
    await expect(uploadVideo(ID.content, file)).rejects.toThrow(/What has arrived is kept/);
    expect(parts).toHaveLength(8);
    expect(names(sent)).toEqual(['startVideoUpload']);

    await uploadVideo(ID.content, file);
    expect(parts[8].range).toBe('bytes 1400000-2071104/2071105');
    expect(parts).toHaveLength(9);
    expect((await joined(parts)).equals(phoneVideo())).toBe(true);
    expect(names(sent)).toEqual(['startVideoUpload', 'finishVideoUpload']);
  });

  it('starts anew for another post, or when the permission is about to end', async () => {
    signIn();
    const sent = stubApi({ startVideoUpload: () => permission({ expiresAt: new Date(Date.now() + 3_600_000 + 100).toISOString() }), finishVideoUpload: { data: video } });
    stubCloudinary((request) => (request % 5 === 0 ? 200 : 'lost'));
    const file = fileOf(phoneVideo());
    await expect(uploadVideo(ID.content, file)).rejects.toThrow();
    await expect(uploadVideo(ID.other, file)).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 120));
    await expect(uploadVideo(ID.other, file)).rejects.toThrow();
    expect(names(sent)).toEqual(['startVideoUpload', 'startVideoUpload', 'startVideoUpload']);
  });

  it('gives up at once when it is refused, and then starts anew', async () => {
    signIn();
    const sent = start();
    const parts = stubCloudinary((request) => (request === 1 ? 400 : 200));
    const file = fileOf(phoneVideo());
    await expect(uploadVideo(ID.content, file)).rejects.toThrow(/was refused/);
    expect(parts).toHaveLength(1);
    await uploadVideo(ID.content, file);
    expect(names(sent)).toEqual(['startVideoUpload', 'startVideoUpload', 'finishVideoUpload']);
  });

  it('asks the server again, without sending the video again, if its answer was lost', async () => {
    signIn();
    let isBroken = true;
    const sent = stubApi({ startVideoUpload: permission(), finishVideoUpload: () => { if (isBroken) throw new TypeError('Failed to fetch'); return { data: video }; } });
    const parts = stubCloudinary();
    const file = fileOf(phoneVideo());
    await expect(uploadVideo(ID.content, file)).rejects.toThrow('Failed to fetch');
    isBroken = false;
    await uploadVideo(ID.content, file);
    expect(parts).toHaveLength(3);
    expect(names(sent)).toEqual(['startVideoUpload', 'finishVideoUpload', 'finishVideoUpload']);
  });
});

describe('Creating a post with a video', () => {
  const POST_PAGE = `/dashboard/content/${ID.content}`;
  const pick = (file: File) => fireEvent.change(screen.getByLabelText('Add image or video'), { target: { files: [file] } });
  const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

  it('shows the video, then uploads it and leads to the post', async () => {
    const sent = stubApi({ createContent: { data: draft() }, startVideoUpload: permission(), finishVideoUpload: { data: video } });
    const parts = stubCloudinary();
    renderScreen(<NewContentPage />);
    pick(fileOf(phoneVideo()));
    expect((await screen.findByLabelText('The chosen video')).getAttribute('src')).toBe('blob:chosen');
    expect(screen.queryByText(/Fix this|Note:/)).toBeNull();
    await press('Save and continue');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(POST_PAGE));
    expect(names(sent)).toEqual(['createContent', 'startVideoUpload', 'finishVideoUpload']);
    // As Instagram wants it: the index first
    const arrived = fileOf(await joined(parts));
    expect((await look(arrived)).isIndexFirst).toBe(true);
  });

  it('says before uploading what does not fit, and refuses other kinds', async () => {
    renderScreen(<NewContentPage />);
    pick(fileOf(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(100)]), 'a.webm', 'video/webm'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/WebM videos cannot be published/);
    pick(fileOf(madeVideo({ width: 3840, height: 2160 })));
    expect((await screen.findByText(/at most 1920 pixels wide/)).textContent).toMatch(/Fix this: Instagram videos.*This one is 3840/);
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Remove video');
    expect(screen.getByLabelText('Add image or video')).toBeTruthy();
  });

  it('can be stopped, and goes on without a second post', async () => {
    const sent = stubApi({ createContent: { data: draft() }, listMedia: { data: [] }, startVideoUpload: permission(), finishVideoUpload: { data: video } });
    let isSlow = true;
    const parts = stubCloudinary((request) => (request === 2 && isSlow ? 'hangs' : 200));
    renderScreen(<NewContentPage />);
    pick(fileOf(phoneVideo()));
    await screen.findByLabelText('The chosen video');
    await press('Save and continue');
    await waitFor(() => expect(parts).toHaveLength(2));
    expect(screen.getByRole('progressbar', { name: 'Uploading the video' }).getAttribute('aria-valuenow')).toBe('50');
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented, 'closing the page asks first').toBe(true);
    await press('Stop');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your text is saved, but the video was not uploaded.*can go on where it was.*Continue without the video/);
    isSlow = false;
    await press('Try again');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(POST_PAGE));
    expect(parts.map(({ range }) => range.slice(6, 14))).toEqual(['0-699999', '700000-1', '700000-1', '1400000-']);
    expect(names(sent)).toEqual(['createContent', 'startVideoUpload', 'listMedia', 'finishVideoUpload']);
  });
});

describe('The page of a post with a video', () => {
  const show = (media: Media[]) => {
    let stored = media;
    const sent = stubApi({
      getWorkspace: { data: authResult().workspace }, getContent: { data: draft() }, listMedia: () => ({ data: stored }), listPublications: { data: [] },
      startVideoUpload: permission(), finishVideoUpload: () => { stored = [video]; return { data: video }; },
    });
    renderScreen(<ContentDetailPage />);
    return sent;
  };

  it('plays it, with size and length, and says whether it fits', async () => {
    show([video]);
    const player = await screen.findByLabelText('party.mp4');
    expect([player.tagName, player.getAttribute('src')]).toEqual(['VIDEO', video.url]);
    expect(screen.getByText('1.98 MB · 1080 × 1920 · 1:05')).toBeTruthy();
    expect((await screen.findByRole('region', { name: 'Ready to publish?' })).textContent).toMatch(/Facebook: ready.*Instagram: ready/);
    expect(screen.queryByRole('button', { name: 'Fit for Instagram' })).toBeNull();
    fireEvent.error(player);
    expect(screen.getByText(/This browser cannot show this video. It can be published all the same./)).toBeTruthy();
  });

  it('uploads one that is added later, and publishing waits for it', async () => {
    const sent = show([]);
    const parts = stubCloudinary();
    fireEvent.change(await screen.findByLabelText('Add image or video'), { target: { files: [fileOf(phoneVideo())] } });
    await waitFor(() => expect(parts.length).toBeGreaterThan(0));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Publish or schedule' }).disabled).toBe(true);
    expect(await screen.findByLabelText('party.mp4')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Publish or schedule' }).disabled).toBe(false));
    expect(names(sent).filter((name) => /Video/.test(name))).toEqual(['startVideoUpload', 'finishVideoUpload']);
  });

  it('says that Facebook is preparing it', async () => {
    const publication: Publication = {
      id: ID.publication, workspace: ID.workspace, content: ID.content, socialAccount: ID.facebook, platform: 'facebook', asReel: false, status: 'publishing', attempts: 1, platformPostId: null, platformUrl: null,
      publishedAt: null, lastAttemptAt: DATE, nextAttemptAt: null, error: { code: 'VIDEO_PROCESSING', message: 'Facebook is preparing the video. This can take some minutes.' }, ...dates,
    };
    stubApi({ getWorkspace: { data: authResult().workspace }, listPublications: { data: [publication] } });
    renderScreen(<PublicationStatus contentId={ID.content} />);
    const text = await screen.findByText(/Facebook is preparing the video/);
    expect(text.className).not.toMatch(/red/);
    expect(screen.getByText('Publishing')).toBeTruthy();
  });
});
