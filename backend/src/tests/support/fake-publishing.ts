import { createHmac } from 'node:crypto';

export interface SentPost {
  id: string;
  text: string;
  createdAt: Date;
}
type Reply = Response | Error;

/** Meta's publishing endpoints, following the documented responses. */
export class FakePublishing {
  /** Posts that are really public, whatever the response said. */
  facebookPosts: SentPost[] = [];
  instagramPosts: SentPost[] = [];
  containers = new Map<string, { status: string; text: string }>();
  calls: string[] = [];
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
    return this.calls.filter((call) => /^POST .*\/(feed|photos|media_publish)$/.test(call)).length;
  }

  install(): void {
    global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.hostname !== 'graph.facebook.com') return this.realFetch(input, init);
      const path = url.pathname.replace(/^\/v[\d.]+/, '');
      const method = init?.method ?? 'GET';
      this.calls.push(`${method} ${path}`);
      const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '') ?? '';
      const proof = createHmac('sha256', process.env.META_APP_SECRET!).update(token).digest('hex');
      if (url.searchParams.get('appsecret_proof') !== proof) return FakePublishing.error(400, 100);
      const reply = method === 'POST' ? this.post(path, new URLSearchParams(String(init?.body))) : this.get(path);
      if (reply instanceof Error) throw reply;
      return reply;
    }) as typeof fetch;
  }

  uninstall(): void {
    global.fetch = this.realFetch;
  }

  reset(): void {
    Object.assign(this, {
      facebookPosts: [], instagramPosts: [], containers: new Map(), calls: [], images: { facebook: [], instagram: [] },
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
    if (path.endsWith('/media')) {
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

  private get(path: string): Reply {
    const container = this.containers.get(path.slice(1));
    if (container) return this.json({ status_code: container.status });
    if (this.instagramPosts.some(({ id }) => path === `/${id}`)) {
      return this.permalink ? this.json({ permalink: this.permalink }) : FakePublishing.error(500, 2);
    }
    if (path.endsWith('/feed')) {
      return this.feedUnavailable
        ? FakePublishing.error(500, 2)
        : this.json({ data: this.facebookPosts.map(({ id, text, createdAt }) => ({ id, message: text, created_time: createdAt })) });
    }
    if (path.endsWith('/media')) {
      return this.json({ data: this.instagramPosts.map(({ id, text, createdAt }) => ({ id, caption: text, timestamp: createdAt })) });
    }
    return FakePublishing.error(400, 100);
  }
}
