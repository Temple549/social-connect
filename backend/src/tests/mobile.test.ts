/** The mobile app's own endpoints, over HTTP with a real database. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { closeRedisConnection } from '../config/redis';
import { errorResponseSchema } from '../contracts';
import { mobileEndpoints } from '../mobile/contract';
import { Session } from '../models/Session';
import { User } from '../models/User';
import { hashPassword } from '../services/auth.service';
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

/** The version of the app in this repository. */
const currentVersion = (): string =>
  JSON.parse(readFileSync(path.resolve('../mobile/app.json'), 'utf8')).expo.version;

const renew = (loginToken: string) => call('mobileRenew', { body: { loginToken } });

before(async () => {
  await connectTestDatabase('mobile_test');
  await Promise.all([User.init(), Session.init()]);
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

test('the app receives a login that is stored only as a hash, and no cookie', async () => {
  const { email } = await signUp();
  const response = await fetch(`${baseUrl}${mobileEndpoints.mobileLogin.path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123' }),
  });
  assert.equal(response.headers.get('set-cookie'), null);
  const { data } = (await response.json()) as { data: { loginToken: string; user: { id: string } } };

  const stored = await Session.find({ user: data.user.id }).lean();
  assert.equal(stored.length, 2);
  assert.ok(stored.every(({ isKept }) => isKept));
  assert.ok(!JSON.stringify(stored).includes(data.loginToken));
});

test('the web sign-in does not put its login in the answer', async () => {
  const { email } = await signUp();
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123' }),
  });
  const { data } = (await response.json()) as { data: Record<string, unknown> };
  assert.deepEqual(Object.keys(data).sort(), ['accessToken', 'expiresIn', 'user', 'workspace']);
});

test('renewing gives a working access token, also several times at once', async () => {
  const { loginToken } = await signUp();
  const results = await Promise.all([renew(loginToken), renew(loginToken), renew(loginToken)]);
  assert.deepEqual(results.map(({ status }) => status), [200, 200, 200]);
  assert.ok(results[0].body.data.expiresIn > 0);
  const connect = await call('mobileConnectMeta', { token: results[0].body.data.accessToken });
  assert.equal(connect.status, 200);
});

test('a new password ends the login of every phone', async () => {
  const phone = await signUp();
  await User.updateOne({ _id: phone.user.id }, { $set: { password: await hashPassword('Another456') } });
  assert.equal((await renew(phone.loginToken)).status, 401);

  const again = await call('mobileLogin', { body: { email: phone.email, password: 'Another456' } });
  assert.equal((await renew(again.body.data.loginToken)).status, 200);
});

test('ended, suspended, unknown and signed-out logins are refused', async () => {
  const ended = await signUp();
  await Session.updateMany({ user: ended.user.id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
  assert.equal((await renew(ended.loginToken)).status, 401);

  const suspended = await signUp();
  await User.updateOne({ _id: suspended.user.id }, { $set: { status: 'suspended' } });
  assert.equal((await renew(suspended.loginToken)).status, 403);

  assert.equal((await renew('a'.repeat(64))).status, 401);
  assert.equal((await renew('not a login')).status, 400);

  const phone = await signUp();
  const tablet = await call('mobileLogin', { body: { email: phone.email, password: 'Password123' } });
  await call('mobileLogout', { body: { loginToken: phone.loginToken } });
  assert.equal((await renew(phone.loginToken)).status, 401);
  assert.equal((await renew(tablet.body.data.loginToken)).status, 200, 'other devices stay signed in');
});

test('changing the password keeps this phone signed in, with a new secret, and ends other logins', async () => {
  const phone = await signUp();
  const tablet = await call('mobileLogin', { body: { email: phone.email, password: 'Password123' } });
  const token = phone.accessToken;
  const account = await call('mobileAccount', { token, body: { loginToken: phone.loginToken } });
  assert.equal(account.body.data.otherLogins, 1);

  const passwords = { currentPassword: 'Password123', newPassword: 'Another456' };
  const wrong = await call('mobileChangePassword', {
    token,
    body: { ...passwords, currentPassword: 'Wrong', loginToken: phone.loginToken },
  });
  assert.equal(wrong.status, 400);
  assert.ok(wrong.body.error.data.fields.currentPassword);
  const same = await call('mobileChangePassword', {
    token,
    body: { currentPassword: 'Password123', newPassword: 'Password123', loginToken: phone.loginToken },
  });
  assert.equal(same.status, 400);
  assert.equal((await renew(phone.loginToken)).status, 200, 'a refusal changes nothing');

  const changed = await call('mobileChangePassword', {
    token,
    body: { ...passwords, loginToken: phone.loginToken },
  });
  assert.equal(changed.status, 200);
  assert.equal((await renew(changed.body.data.loginToken)).status, 200);
  assert.equal((await renew(phone.loginToken)).status, 401, 'a copy of the old secret ends');
  assert.equal((await renew(tablet.body.data.loginToken)).status, 401);
});

test('signing out other devices ends only those of the same user', async () => {
  const phone = await signUp();
  const tablet = await call('mobileLogin', { body: { email: phone.email, password: 'Password123' } });
  const stranger = await signUp();

  // Someone else's login cannot be named as one's own
  const mixed = await call('mobileSignOutOthers', {
    token: stranger.accessToken,
    body: { loginToken: phone.loginToken },
  });
  assert.equal(mixed.status, 401);
  assert.equal((await renew(phone.loginToken)).status, 200);

  const ended = await call('mobileSignOutOthers', {
    token: phone.accessToken,
    body: { loginToken: phone.loginToken },
  });
  assert.equal((await renew(ended.body.data.loginToken)).status, 200);
  assert.equal((await renew(tablet.body.data.loginToken)).status, 401);
  assert.equal((await call('mobileAccount', { body: { loginToken: phone.loginToken } })).status, 401);
});

test('guessing the password of one person stops after five tries, and nobody else is locked out', async () => {
  const [victim, neighbour] = [await signUp(), await signUp()];
  const signIn = (email: string, password: string) => call('mobileLogin', { body: { email, password } });
  for (let n = 0; n < 5; n += 1) {
    assert.equal((await signIn(victim.email, `Wrong${n}`)).status, 401);
  }
  assert.equal((await signIn(victim.email, 'Password123')).status, 429);
  assert.equal((await signIn(neighbour.email, 'Password123')).status, 200);
});

test('the server says which apps are too old, and never the one it is released with', async () => {
  const { status, body } = await call('mobileApp');
  assert.equal(status, 200);
  const [minimum, current] = [body.data.minimumVersion, currentVersion()].map((version: string) =>
    version.split('.').map(Number)
  );
  const firstDifference = minimum.findIndex((part, n) => part !== current[n]);
  assert.ok(firstDifference === -1 || minimum[firstDifference] < current[firstDifference]);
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
