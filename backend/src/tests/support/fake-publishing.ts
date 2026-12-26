import { createHmac } from 'node:crypto';

export interface SentPost {
  id: string;
  text: string;
  createdAt: Date;
}
type Reply = Response | Error;

interface FakeReel {
  /** Undefined until it is told to go public. */
  post?: SentPost;
  fileUrl?: string;
  state: string;
  uploading: string;
  processing: string;
  processingError?: string;
  publishing: string;
  publishStatus?: string;
}
/** As in Meta's guide: the file arrives at once, and preparing starts with publishing. */
const readyReel = () => ({
  afterLoading: { state: 'upload_complete', uploading: 'complete' },
  afterFinish: { state: 'processing', processing: 'in_progress' },
});
export const PUBLIC_REEL = { state: 'ready', processing: 'complete', publishing: 'complete', publishStatus: 'published' };

/** Meta's publishing endpoints, following the documented responses. */
export class FakePublishing {
  /** Posts that are really public, whatever the response said. */
  facebookPosts: SentPost[] = [];
  instagramPosts: SentPost[] = [];
  containers = new Map<string, { status: string; text: string }>();
  calls: string[] = [];
  /** Videos that Facebook accepted, and how far it is with each. Only a ready one shows in the feed. */
  videos = new Map<string, SentPost & { url: string; state: string }>();
  newVideoState = 'processing';
  /** Reels on Facebook, from the first step on. */
  reels = new Map<string, FakeReel>();
  /** What becomes of a new Reel when its file is loaded, and when it is told to go public. */
  newReel: { afterLoading: Partial<FakeReel>; afterFinish: Partial<FakeReel> } = readyReel();
  /** Replaces the answer to loading the file of a Reel. */
  loadReplies: Reply[] = [];
  /** What Instagram was asked to prepare. */
  containerRequests: Array<Record<string, string>> = [];
  /** The number Instagram gives for a failed container. */
  containerProblem?: number;
  /** The image addresses each platform was asked to fetch. */
  images = { facebook: [] as string[], instagram: [] as string[] };
  newContainerStatus = 'FINISHED';
  /**
   * Replaces the reply to a request that would make a post public.
   * `takesEffect` says whether the post appears anyway.
   */
  submitReplies: Array<{ reply: Reply; takesEffect: boolean }> = [];
  feedUnavailable = false;
  permalink?: string = 'https://www.instagram.com/p/AbC123/';
  private nextId = 1;
  private readonly realFetch = global.fetch;

  static error(status: number, code: number, subcode?: number, headers?: Record<string, string>): Response {
    return new Response(
      JSON.stringify({ error: { message: 'provider-detail-must-never-leak', code, error_subcode: subcode } }),
      { status, headers }
    );
  }

  static networkError(code: string): Error {
    return Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) });
  }

  /** How many times a post was sent to Meta, successfully or not. */
  get submissions(): number {
    return this.calls.filter((call) => /^POST .*\/(feed|photos|videos|media_publish|video_reels finish)$/.test(call)).length;
  }

  install(): void {
    global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.hostname === 'rupload.facebook.com') return this.answer(this.load(url, new Headers(init?.headers)));
      if (url.hostname !== 'graph.facebook.com') return this.realFetch(input, init);
      const path = url.pathname.replace(/^\/v[\d.]+/, '');
      const method = init?.method ?? 'GET';
      const phase = path.endsWith('/video_reels') ? ` ${new URLSearchParams(String(init?.body)).get('upload_phase')}` : '';
      this.calls.push(`${method} ${path}${phase}`);
      const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '') ?? '';
      const proof = createHmac('sha256', process.env.META_APP_SECRET!).update(token).digest('hex');
      if (url.searchParams.get('appsecret_proof') !== proof) return FakePublishing.error(400, 100);
      const reply = method === 'POST' ? this.post(path, new URLSearchParams(String(init?.body))) : this.get(path, url.searchParams.get('fields') ?? '');
      return this.answer(reply);
    }) as typeof fetch;
  }

  private answer(reply: Reply): Response {
    if (reply instanceof Error) throw reply;
    return reply;
  }

  /** Facebook loads the file of a Reel. */
  private load(url: URL, headers: Headers): Reply {
    const [, id] = /^\/video-upload\/v[\d.]+\/([^/]+)$/.exec(url.pathname) ?? [];
    this.calls.push(`LOAD ${id}`);
    const planned = this.loadReplies.shift();
    if (planned) return planned;
    const reel = this.reels.get(id);
    const fileUrl = headers.get('file_url');
    if (!reel || !fileUrl || !headers.get('Authorization')?.startsWith('OAuth ')) {
      return new Response(JSON.stringify({ debug_info: { type: 'ProcessingFailedError', message: 'provider-detail-must-never-leak' } }), { status: 400 });
    }
    Object.assign(reel, { fileUrl, ...this.newReel.afterLoading });
    return this.json({ success: true });
  }

  uninstall(): void {
    global.fetch = this.realFetch;
  }

  reset(): void {
    Object.assign(this, {
      facebookPosts: [], instagramPosts: [], containers: new Map(), videos: new Map(), newVideoState: 'processing', reels: new Map(), newReel: readyReel(), loadReplies: [],
      containerRequests: [], containerProblem: undefined, calls: [], images: { facebook: [], instagram: [] },
      newContainerStatus: 'FINISHED', submitReplies: [], feedUnavailable: false,
      permalink: 'https://www.instagram.com/p/AbC123/',
    });
  }

  private json = (body: unknown) => new Response(JSON.stringify(body));

  private submit(list: SentPost[], text: string, toBody: (id: string) => unknown, onEffect?: () => void): Reply {
    const planned = this.submitReplies.shift();
    if (planned && !planned.takesEffect) return planned.reply;
    const id = `post_${this.nextId++}`;
    list.push({ id, text, createdAt: new Date() });
    onEffect?.();
    return planned?.reply ?? this.json(toBody(id));
  }

  private post(path: string, fields: URLSearchParams): Reply {
    if (path.endsWith('/feed')) {
      return this.submit(this.facebookPosts, fields.get('message')!, (id) => ({ id }));
    }
    if (path.endsWith('/photos')) {
      this.images.facebook.push(fields.get('url')!);
      return this.submit(this.facebookPosts, fields.get('caption')!, (id) => ({ id: `photo_of_${id}`, post_id: id }));
    }
    if (path.endsWith('/videos')) {
      const list: SentPost[] = [];
      return this.submit(list, fields.get('description')!, (id) => ({ id: `video_of_${id}` }), () => {
        const [post] = list;
        this.videos.set(`video_of_${post.id}`, { ...post, url: fields.get('file_url')!, state: this.newVideoState });
      });
    }
    if (path.endsWith('/video_reels')) {
      if (fields.get('upload_phase') === 'start') {
        const id = `reel_${this.nextId++}`;
        this.reels.set(id, { state: 'uploading', uploading: 'not_started', processing: 'not_started', publishing: 'not_started' });
        return this.json({ video_id: id, upload_url: 'https://elsewhere.example/must-not-be-used' });
      }
      const reel = this.reels.get(fields.get('video_id')!);
      if (!reel || fields.get('video_state') !== 'PUBLISHED') return FakePublishing.error(400, 100);
      const list: SentPost[] = [];
      return this.submit(list, fields.get('description')!, () => ({ success: true }), () => {
        Object.assign(reel, { post: list[0], ...this.newReel.afterFinish });
      });
    }
    if (path.endsWith('/media')) {
      this.containerRequests.push(Object.fromEntries(fields));
      this.images.instagram.push(fields.get('image_url')!);
      const id = `container_${this.nextId++}`;
      this.containers.set(id, { status: this.newContainerStatus, text: fields.get('caption')! });
      return this.json({ id });
    }
    if (path.endsWith('/media_publish')) {
      const container = this.containers.get(fields.get('creation_id')!)!;
      return this.submit(this.instagramPosts, container.text, (id) => ({ id }), () => {
        container.status = 'PUBLISHED';
      });
    }
    return FakePublishing.error(400, 100);
  }

  private get(path: string, fields: string): Reply {
    const container = this.containers.get(path.slice(1));
    if (container) {
      return this.json(
        fields === 'status' ? { status: `Error: Media upload has failed with error code ${this.containerProblem}` } : { status_code: container.status }
      );
    }
    const video = this.videos.get(path.slice(1));
    if (video) {
      const failed = video.state === 'error';
      return this.json({
        id: path.slice(1),
        status: {
          video_status: video.state,
          processing_phase: { status: failed ? 'error' : 'complete', ...(failed ? { error: { message: 'provider-detail-must-never-leak' } } : {}) },
          publishing_phase: { status: video.state === 'ready' ? 'complete' : 'not_started' },
        },
      });
    }
    const reel = this.reels.get(path.slice(1));
    if (reel) {
      const error = reel.processingError ? { error: { message: reel.processingError } } : {};
      return this.json({
        id: path.slice(1),
        status: {
          video_status: reel.state,
          uploading_phase: { status: reel.uploading },
          processing_phase: { status: reel.processing, ...error },
          publishing_phase: { status: reel.publishing, ...(reel.publishStatus ? { publish_status: reel.publishStatus } : {}) },
        },
      });
    }
    if (this.instagramPosts.some(({ id }) => path === `/${id}`)) {
      return this.permalink ? this.json({ permalink: this.permalink }) : FakePublishing.error(500, 2);
    }
    if (path.endsWith('/feed')) {
      return this.feedUnavailable
        ? FakePublishing.error(500, 2)
        : this.json({
            data: [
              ...this.facebookPosts,
              ...[...this.videos.values()].filter(({ state }) => state === 'ready'),
              ...[...this.reels.values()].flatMap(({ post, publishStatus }) => (post && publishStatus === 'published' ? [post] : [])),
            ]
              .map(({ id, text, createdAt }) => ({ id, message: text, created_time: createdAt })),
          });
    }
    if (path.endsWith('/media')) {
      return this.json({ data: this.instagramPosts.map(({ id, text, createdAt }) => ({ id, caption: text, timestamp: createdAt })) });
    }
    return FakePublishing.error(400, 100);
  }
}
