import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APIError, buildUrl, endpoints, request } from '@/lib/api/client';
import { totalsByMetric } from '@/lib/analytics/totals';
import type { Metric } from '@/types/api';
import { DATE, ID } from './support';

const reply = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  ));
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => { throw new Error('Expected a failure'); },
    (error: unknown) => error as APIError
  );

describe('API client', () => {
  beforeEach(() => localStorage.clear());

  it('builds URLs from the contract and leaves out empty query values', () => {
    expect(buildUrl(endpoints.getContent, { params: { id: 'a/b' } })).toBe('http://api.test/api/v1/content/a%2Fb');
    expect(buildUrl(endpoints.listContent, { query: { page: 2, status: undefined } })).toBe('http://api.test/api/v1/content?page=2');
  });

  it('returns a response that matches the contract', async () => {
    reply(200, { data: { url: 'https://www.facebook.com/x' } });
    const { data } = await request(endpoints.connectMeta, { token: 't' });
    expect(data.url).toBe('https://www.facebook.com/x');
  });

  it.each([
    ['a bare array', []],
    ['the old wrapper', { accounts: [] }],
    ['_id instead of id', { data: [{ _id: ID.facebook }] }],
    ['not JSON', '<html></html>'],
  ])('rejects %s instead of passing it on', async (_label, body) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reply(200, body);
    const error = await failure(request(endpoints.listSocialAccounts, { token: 't' }));
    expect(error).toBeInstanceOf(APIError);
    expect(error.message).toMatch(/unexpected response/i);
  });

  it('exposes the message, code and field errors the server sent', async () => {
    reply(400, { error: { code: 'VALIDATION_ERROR', message: 'Validation failed.', data: { fields: { email: 'Invalid email address.' } } } });
    const error = await failure(request(endpoints.login, { body: { email: 'x', password: 'y' } }));
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', message: 'Validation failed.', fields: { email: 'Invalid email address.' } });
  });

  it('copes with an error that is not from our API', async () => {
    reply(502, '<html>Bad gateway</html>');
    expect(await failure(request(endpoints.connectMeta, { token: 't' }))).toMatchObject({ status: 502, message: 'Request failed with status 502' });
  });

  it('ends the session on 401 only when a token was sent', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    const body = { error: { code: 'AUTHENTICATION_ERROR', message: 'Invalid email or password.' } };

    localStorage.setItem('social_connect_token', 'old');
    reply(401, body);
    await failure(request(endpoints.login, { body: { email: 'a@b.co', password: 'x' } }));
    expect(assign).not.toHaveBeenCalled();
    expect(localStorage.getItem('social_connect_token')).toBe('old');

    await failure(request(endpoints.connectMeta, { token: 'old' }));
    expect(assign).toHaveBeenCalledWith('/auth/login?expired=1');
    expect(localStorage.getItem('social_connect_token')).toBeNull();
  });
});

describe('metric totals', () => {
  const metric = (publication: string, name: string, value: number, measuredAt = DATE): Metric => ({
    id: ID.other, workspace: ID.workspace, content: ID.content, publication, platform: 'facebook', name, value, period: 'lifetime', measuredAt,
  });

  it('uses only the newest reading per post, then adds posts together', () => {
    expect(totalsByMetric([
      metric(ID.publication, 'reach', 10, '2026-12-01T00:00:00.000Z'),
      metric(ID.publication, 'reach', 25, '2026-12-03T00:00:00.000Z'),
      metric(ID.publication, 'reach', 20, '2026-12-02T00:00:00.000Z'),
      metric(ID.other, 'reach', 5),
      metric(ID.other, 'engagement', 0),
    ])).toEqual([{ name: 'reach', value: 30 }, { name: 'engagement', value: 0 }]);
  });
});
