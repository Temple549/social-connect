import { describe, expect, it, vi } from 'vitest';
import { APIError, buildUrl, endpoints, request } from '@/lib/api/client';
import { ID } from './support';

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
});
