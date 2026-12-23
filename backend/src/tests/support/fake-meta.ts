import { createHmac } from 'node:crypto';

export interface MetaCall {
  method: string;
  path: string;
  query: URLSearchParams;
  token?: string;
}

export interface FakePage {
  id: string;
  name: string;
  tasks?: string[];
  instagram?: { id: string; username: string };
}

const SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'pages_read_user_content',
  'pages_manage_engagement', 'read_insights', 'instagram_basic', 'instagram_content_publish',
  'instagram_manage_comments', 'instagram_manage_insights',
];

/**
 * A stand-in for graph.facebook.com that follows Meta's documented responses.
 * It issues different tokens at each stage, so tests can prove which one was used.
 */
export class FakeMeta {
  calls: MetaCall[] = [];
  scopes = [...SCOPES];
  granularScopes: Array<{ scope: string; target_ids?: string[] }> = [];
  pages: FakePage[] = [];
  adAccounts: Array<{ id: string; name: string; account_id: string }> = [];
  tokenAppId = process.env.META_APP_ID!;
  invalidTokens = new Set<string>();
  dataAccessExpiresAt = Math.floor(Date.now() / 1000) + 90 * 86_400;
  /** How far this machine's clock runs ahead of Meta's. */
  clockAheadSeconds = 0;
  /** Return a response, or throw, to replace the normal behaviour of a path. */
  override?: (call: MetaCall) => Response | undefined;
  private realFetch = global.fetch;

  static error(status: number, code: number, message = 'provider-detail-must-never-leak') {
    return new Response(JSON.stringify({ error: { message, type: 'OAuthException', code } }), { status });
  }

  install(): void {
    global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.hostname !== 'graph.facebook.com') return this.realFetch(input, init);
      const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '');
      const call: MetaCall = {
        method: init?.method ?? 'GET',
        path: url.pathname.replace(/^\/v[\d.]+/, ''),
        query: url.searchParams,
        token,
      };
      this.calls.push(call);
      return this.override?.(call) ?? this.reply(call);
    }) as typeof fetch;
  }

  uninstall(): void {
    global.fetch = this.realFetch;
  }

  reset(): void {
    Object.assign(this, {
      calls: [], scopes: [...SCOPES], granularScopes: [], pages: [], adAccounts: [],
      tokenAppId: process.env.META_APP_ID, invalidTokens: new Set(), clockAheadSeconds: 0, override: undefined,
    });
  }

  callsTo(path: string): MetaCall[] {
    return this.calls.filter((call) => call.path === path);
  }

  /** Whether a call carries a valid signature for its token. Meta accepts it with or without a time. */
  static isSigned({ query, token }: MetaCall): boolean {
    const time = query.get('appsecret_time');
    const expected = createHmac('sha256', process.env.META_APP_SECRET!)
      .update(time === null ? `${token}` : `${token}|${time}`)
      .digest('hex');
    return query.get('appsecret_proof') === expected;
  }

  private reply(call: MetaCall): Response {
    const { path, query, token } = call;
    const json = (body: unknown) => new Response(JSON.stringify(body));

    // Seen live on 2026-12-23: "The appsecret_time is a future timestamp".
    const signedAt = Number(query.get('appsecret_time') ?? 0);
    if (signedAt > Math.floor(Date.now() / 1000) - this.clockAheadSeconds) return FakeMeta.error(400, 100);
    if (query.has('appsecret_proof') && !FakeMeta.isSigned(call)) return FakeMeta.error(400, 100);

    if (path === '/oauth/access_token') {
      if (query.get('client_secret') !== process.env.META_APP_SECRET) return FakeMeta.error(400, 1);
      if (query.get('grant_type') === 'fb_exchange_token') {
        return query.get('fb_exchange_token') === 'secret-short-user-token'
          ? json({ access_token: 'secret-long-user-token', token_type: 'bearer', expires_in: 5_183_944 })
          : FakeMeta.error(400, 190);
      }
      return query.get('code')?.startsWith('good-code') &&
        query.get('redirect_uri') === process.env.META_OAUTH_REDIRECT_URI
        ? json({ access_token: 'secret-short-user-token', token_type: 'bearer', expires_in: 5_000 })
        : FakeMeta.error(400, 100);
    }

    if (path === '/debug_token') {
      const inspected = query.get('input_token')!;
      if (token !== `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`) return FakeMeta.error(400, 190);
      const isPage = inspected.startsWith('secret-page-token');
      // Page tokens made from a short-lived user token are short-lived too.
      const expiresAt = isPage
        ? inspected.endsWith('-long') ? 0 : Math.floor(Date.now() / 1000) + 3_600
        : Math.floor(Date.now() / 1000) + 5_183_944;
      return json({
        data: {
          app_id: this.tokenAppId, type: isPage ? 'PAGE' : 'USER', user_id: 'fb-user',
          is_valid: !this.invalidTokens.has(inspected), expires_at: expiresAt,
          data_access_expires_at: this.dataAccessExpiresAt,
          scopes: this.scopes, granular_scopes: this.granularScopes,
        },
      });
    }

    const life = token === 'secret-long-user-token' ? 'long' : 'short';
    const describe = (page: FakePage) => ({
      id: page.id, name: page.name, tasks: page.tasks ?? ['CREATE_CONTENT', 'MODERATE', 'ANALYZE'],
      access_token: `secret-page-token-${page.id}-${life}`,
      ...(page.instagram ? { instagram_business_account: { id: page.instagram.id } } : {}),
    });
    if (path === '/me/accounts') {
      const start = Number(query.get('after') ?? 0);
      const size = 2;
      const more = start + size < this.pages.length;
      return json({
        data: this.pages.slice(start, start + size).map(describe),
        paging: { cursors: { after: String(start + size) }, ...(more ? { next: 'https://evil.example/next' } : {}) },
      });
    }
    if (path === '/me/adaccounts') return json({ data: this.adAccounts });
    const page = this.pages.find(({ id }) => path === `/${id}`);
    if (page) return json(describe(page));
    const instagram = this.pages.map((item) => item.instagram).find((item) => item && path === `/${item.id}`);
    if (instagram) return json(instagram);
    return FakeMeta.error(400, 100);
  }
}
