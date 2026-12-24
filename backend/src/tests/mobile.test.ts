/** The mobile app's own endpoints, over HTTP with a real database. */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { closeRedisConnection } from '../config/redis';
import { errorResponseSchema } from '../contracts';
import { mobileEndpoints } from '../mobile/contract';
import { RefreshToken } from '../mobile/refresh-token.model';
import { ROTATION_GRACE_MS } from '../mobile/refresh-token.service';
import { User } from '../models/User';
import { connectTestDatabase } from './support/test-environment';

let server: Server;
let baseUrl: string;

async function call(
  name: keyof typeof mobileEndpoints,
  { body, token, query = '' }: { body?: unknown; token?: string; query?: string } = {}
) {
  const endpoint = mobileEndpoints[name];
  const response = await fetch(`${baseUrl}${endpoint.path}${query}`, {
    method: endpoint.method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: any = await response.json();
  const schema = response.status === endpoint.status ? endpoint.response : errorResponseSchema;
  assert.ok(isDeepStrictEqual(json, schema.parse(json)), `${name} breaks its contract`);
  return { status: response.status, body: json };
}

async function signUp() {
  const email = `mobile-${new Types.ObjectId()}@example.test`;
  const { status, body } = await call('mobileRegister', {
    body: { email, password: 'Password123', firstName: 'Mo', lastName: 'Bile', workspaceName: 'Mobile' },
  });
  assert.equal(status, 201);
  return { email, ...body.data };
}

const refresh = (refreshToken: string) => call('mobileRefresh', { body: { refreshToken } });

before(async () => {
  await connectTestDatabase('mobile_test');
  await Promise.all([User.init(), RefreshToken.init()]);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
});

after(async () => {
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await closeRedisConnection();
});

test('signing in returns a refresh token that is stored only as a hash', async () => {
  const { email } = await signUp();
  const { status, body } = await call('mobileLogin', { body: { email, password: 'Password123' } });

  assert.equal(status, 200);
  const stored = await RefreshToken.find({ user: body.data.user.id }).lean();
  assert.equal(stored.length, 2);
  assert.ok(!JSON.stringify(stored).includes(body.data.refreshToken));
});

test('the web sign-in does not hand out refresh tokens', async () => {
  const { email } = await signUp();
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123' }),
  });
  const { data } = (await response.json()) as { data: Record<string, unknown> };
  assert.deepEqual(Object.keys(data).sort(), ['accessToken', 'user', 'workspace']);
});

test('refreshing replaces the token, tolerates a quick retry, and detects later reuse', async () => {
  const { refreshToken } = await signUp();
  const first = await refresh(refreshToken);
  assert.equal(first.status, 200);
  assert.notEqual(first.body.data.refreshToken, refreshToken);
  assert.equal((await refresh(refreshToken)).status, 200, 'a lost response can be retried');

  await RefreshToken.updateMany(
    { rotatedAt: { $exists: true } },
    { $set: { rotatedAt: new Date(Date.now() - ROTATION_GRACE_MS - 1000) } }
  );
  assert.equal((await refresh(refreshToken)).status, 401);
  assert.equal((await refresh(first.body.data.refreshToken)).status, 401, 'the whole sign-in ends');
});

test('simultaneous refreshes never end the session', async () => {
  const { refreshToken } = await signUp();
  const results = await Promise.all([refresh(refreshToken), refresh(refreshToken), refresh(refreshToken)]);
  assert.deepEqual(results.map(({ status }) => status), [200, 200, 200]);
});

test('expired tokens, suspended users and signed-out sessions are refused', async () => {
  const expired = await signUp();
  await RefreshToken.updateMany({ user: expired.user.id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
  assert.equal((await refresh(expired.refreshToken)).status, 401);

  const suspended = await signUp();
  await User.updateOne({ _id: suspended.user.id }, { $set: { status: 'suspended' } });
  assert.equal((await refresh(suspended.refreshToken)).status, 401);

  const phone = await signUp();
  const tablet = await call('mobileLogin', { body: { email: phone.email, password: 'Password123' } });
  await call('mobileLogout', { body: { refreshToken: phone.refreshToken } });
  assert.equal((await refresh(phone.refreshToken)).status, 401);
  assert.equal((await refresh(tablet.body.data.refreshToken)).status, 200, 'other devices stay signed in');
});

async function returnFromMeta(connectPath: string, token: string, result: Record<string, string>) {
  const connect = await fetch(`${baseUrl}${connectPath}`, { headers: { Authorization: `Bearer ${token}` } });
  const { data } = (await connect.json()) as { data: { url: string } };
  const state = new URL(data.url).searchParams.get('state')!;
  const query = new URLSearchParams({ ...result, state });
  const response = await fetch(`${baseUrl}/social-accounts/meta/callback?${query}`, { redirect: 'manual' });
  assert.equal(response.status, 302);
  return { state, location: response.headers.get('location')! };
}

test('Meta returns to the app only for connections the app started', async () => {
  const { accessToken } = await signUp();

  for (const purpose of ['social', 'ads']) {
    const path = `/mobile/meta/connect?purpose=${purpose}`;
    const { state, location } = await returnFromMeta(path, accessToken, { code: 'abc' });
    const target = new URL(location);
    assert.equal(`${target.protocol}//${target.host}${target.pathname}`, 'socialconnect://auth/callback');
    assert.equal(target.searchParams.get('code'), 'abc');
    assert.equal(target.searchParams.get('state'), state);
  }

  const denied = await returnFromMeta('/mobile/meta/connect', accessToken, { error: 'access_denied' });
  assert.equal(denied.location, 'socialconnect://auth/callback?error=denied');

  const web = await returnFromMeta('/social-accounts/meta/connect', accessToken, { code: 'abc' });
  assert.ok(web.location.startsWith('http://localhost:3000/auth/callback#code=abc&state='));
});

test('connecting needs a signed-in user', async () => {
  assert.equal((await call('mobileConnectMeta')).status, 401);
});
