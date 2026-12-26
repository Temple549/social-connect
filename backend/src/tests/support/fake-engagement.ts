import { createHmac } from 'node:crypto';

export interface FakeComment {
  id: string;
  text?: string;
  author?: string;
  at?: string;
  canComment?: boolean;
  hidden?: boolean;
  replies?: FakeComment[];
}

/** Names Meta accepts, from its documentation on 2026-12-24. Anything else is an error, as it is there. */
const KNOWN_METRICS = {
  facebook: ['post_media_view', 'post_total_media_view_unique', 'post_clicks', 'post_reactions_by_type_total', 'post_reactions_like_total'],
  instagram: ['views', 'viewers', 'reach', 'likes', 'comments', 'shares', 'saved', 'total_interactions'],
};
const KNOWN_FIELDS = {
  facebook: ['id', 'message', 'from', 'created_time', 'can_comment', 'comments', 'like_count', 'parent'],
  instagram: ['id', 'text', 'timestamp', 'username', 'from', 'hidden', 'replies', 'like_count', 'parent_id'],
};

/** Meta's comment, insight and ads endpoints. Post IDs starting with "ig" are Instagram's. */
export class FakeEngagement {
  comments: FakeComment[] = [];
  metrics: Record<string, unknown> = {};
  retired = new Set<string>();
  campaigns: Array<Record<string, unknown>> = [];
  campaignResult?: Record<string, unknown>;
  currency = 'NGN';
  sentReplies: Array<{ to: string; text: string }> = [];
  calls: string[] = [];
  /** Replaces every answer. For a reply, `takesEffect` says whether it is posted anyway. */
  failure?: { status: number; code: number; takesEffect?: boolean };
  private nextId = 1;
  private readonly realFetch = global.fetch;

  install(): void {
    global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.hostname !== 'graph.facebook.com') return this.realFetch(input, init);
      const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '') ?? '';
      const proof = createHmac('sha256', process.env.META_APP_SECRET!).update(token).digest('hex');
      if (url.searchParams.get('appsecret_proof') !== proof) return this.error(400, 100);
      const path = url.pathname.replace(/^\/v[\d.]+/, '');
      this.calls.push(`${init?.method ?? 'GET'} ${path}`);
      return init?.method === 'POST'
        ? this.reply(path, new URLSearchParams(String(init.body)))
        : this.failure
          ? this.error(this.failure.status, this.failure.code)
          : this.read(path, url.searchParams);
    }) as typeof fetch;
  }

  uninstall(): void {
    global.fetch = this.realFetch;
  }

  reset(): void {
    Object.assign(this, {
      comments: [], metrics: {}, retired: new Set(), campaigns: [], campaignResult: undefined,
      currency: 'NGN', sentReplies: [], calls: [], failure: undefined,
    });
  }

  private json = (body: unknown) => new Response(JSON.stringify(body));
  private error = (status: number, code: number) =>
    new Response(JSON.stringify({ error: { message: 'provider-detail-must-never-leak', code } }), { status });

  private reply(path: string, fields: URLSearchParams): Response {
    if (!this.failure || this.failure.takesEffect) {
      this.sentReplies.push({ to: path.split('/')[1], text: fields.get('message')! });
    }
    return this.failure
      ? this.error(this.failure.status, this.failure.code)
      : this.json({ id: `reply_${this.nextId++}` });
  }

  private read(path: string, query: URLSearchParams): Response {
    const [, id, edge] = path.split('/');
    const platform = id.startsWith('ig') ? 'instagram' : 'facebook';
    if (edge === 'insights' && query.has('metric')) {
      const names = query.get('metric')!.split(',');
      if (names.some((name) => !KNOWN_METRICS[platform].includes(name) || this.retired.has(name))) return this.error(400, 100);
      const reading = (name: string, period: string, value: unknown) => ({ name, period, values: [{ value }] });
      const viewers = 'post_total_media_view_unique';
      return this.json({
        data: [
          ...names.filter((name) => name in this.metrics).map((name) => reading(name, 'lifetime', this.metrics[name])),
          // Seen live on 2026-12-24: the same metric again, counted for one day only
          ...(names.includes(viewers) && viewers in this.metrics ? [reading(viewers, 'day', 0)] : []),
        ],
      });
    }
    if (edge === 'insights') return this.json({ data: this.campaignResult ? [this.campaignResult] : [] });
    if (edge === 'campaigns') return this.page(this.campaigns, query);
    if (!edge) return this.json({ currency: this.currency, id });

    const fields = query.get('fields') ?? '';
    const names = fields.replace(/\.limit\(\d+\)/g, '').split(/[{},]/).filter(Boolean);
    if (names.some((name) => !KNOWN_FIELDS[platform].includes(name))) return this.error(400, 100);
    const describe = (comment: FakeComment): Record<string, unknown> => {
      const all: Record<string, unknown> = platform === 'facebook'
        ? { message: comment.text, created_time: comment.at, can_comment: comment.canComment ?? true,
            from: comment.author && { id: `u-${comment.author}`, name: comment.author },
            comments: comment.replies && { data: comment.replies.map(describe) } }
        : { text: comment.text, timestamp: comment.at, username: comment.author, hidden: comment.hidden ?? false,
            // Not the ID of the account, also when it is the account's own comment
            from: comment.author && { id: `igsid-${comment.author}`, username: comment.author },
            replies: comment.replies && { data: comment.replies.map(describe) } };
      // Only what was asked for comes back
      return { id: comment.id, ...Object.fromEntries(Object.entries(all).filter(([name]) => names.includes(name))) };
    };
    return this.page(this.comments.map(describe), query);
  }

  private page(items: unknown[], query: URLSearchParams): Response {
    const start = Number(query.get('after') ?? 0);
    const end = start + Number(query.get('limit'));
    return this.json({
      data: items.slice(start, end),
      paging: { cursors: { after: String(end) }, ...(end < items.length ? { next: 'https://evil.example/next' } : {}) },
    });
  }
}
