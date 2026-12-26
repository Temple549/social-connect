/** Logins that outlive the short access token: limits, signing out, password changes, misuse. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import app, { apiRouters } from '../app';
import env from '../config/env';
import { closeRedisConnection } from '../config/redis';
import { endpoints, type EndpointContract, type EndpointName } from '../contracts';
import { PasswordResetToken } from '../models/PasswordResetToken';
import { Session } from '../models/Session';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { closeAllQueues } from '../queues/queue-factory';
import { login as checkPassword } from '../services/auth.service';
import { startSession } from '../services/session.service';
import { createContractClient, type CallResult } from './support/contract-client';
import { PRODUCTION_SETTINGS } from './support/production-settings';
import { connectTestDatabase } from './support/test-environment';

const DAY = 86_400_000;
const PASSWORD = 'Password123';
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

// Everything printed while these tests run, to look for secrets at the end
const printed: string[] = [];
const secrets = new Set<string>();
const realWrite = process.stdout.write.bind(process.stdout);

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const secretOf = ({ setCookie }: CallResult) => {
  const secret = /sc_session=([a-f0-9]{64})/.exec(setCookie ?? '')?.[1];
  assert.ok(secret, `a login cookie in ${setCookie}`);
  secrets.add(secret);
  return secret;
};
const withLogin = (secret: string, extra: Record<string, string> = {}) => ({ headers: { cookie: `other=1; sc_session=${secret}`, ...extra } });
const renew = (secret: string, extra?: Record<string, string>) => call('renewSession', withLogin(secret, extra));
const stored = (secret: string) => Session.findOne({ tokenHash: hashOf(secret) }).lean();
const near = (date: Date | undefined, ms: number) => assert.ok(date && Math.abs(date.getTime() - Date.now() - ms) < 60_000, `${date?.toISOString()}`);

async function signUp(): Promise<{ email: string; userId: string; workspaceId: string; secret: string }> {
  const email = `session-${new Types.ObjectId()}@example.test`;
  const answer = await call('register', { body: { email, password: PASSWORD, firstName: 'S', lastName: 'T', workspaceName: 'Sessions' } });
  return { email, userId: answer.body.data.user.id, workspaceId: answer.body.data.workspace.id, secret: secretOf(answer) };
}
const signIn = (email: string, keepSignedIn?: boolean, headers?: Record<string, string>) =>
  call('login', { body: { email, password: PASSWORD, ...(keepSignedIn === undefined ? {} : { keepSignedIn }) }, headers });

before(async () => {
  process.stdout.write = ((chunk: string | Uint8Array, ...rest: []) => {
    printed.push(chunk.toString());
    return realWrite(chunk, ...rest);
  }) as typeof process.stdout.write;
  await connectTestDatabase('socialconnect_sessions_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Session, User, Workspace, PasswordResetToken].map((model) => (model as typeof User).init()));
  await Session.createIndexes();
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
});

after(async () => {
  process.stdout.write = realWrite;
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('the login is a protected cookie, stored only as a hash, and never in the answer', async () => {
  const { email } = await signUp();
  const answer = await signIn(email);
  const secret = secretOf(answer);
  assert.match(answer.setCookie!, /; Path=\/api\/v1\/auth(;|$)/);
  assert.match(answer.setCookie!, /; HttpOnly(;|$)/);
  assert.match(answer.setCookie!, /; SameSite=Strict(;|$)/);
  assert.equal(answer.body.data.expiresIn, 600);
  assert.ok(!answer.text.includes(secret));
  const session = await stored(secret);
  assert.ok(session);
  assert.ok(!JSON.stringify(session).includes(secret), 'the database cannot open it');
  const { password } = (await User.findOne({ email }).select('+password'))!;
  assert.ok(!JSON.stringify(session).includes(password), 'nor does it repeat the password hash');
  assert.ok(!answer.text.includes(session.passwordMark));
});

test('without the box it ends with the browser, after 12 hours at most; with it, after 30 days or 7 unused', async () => {
  const { email } = await signUp();
  for (const choice of [undefined, false]) {
    const answer = await signIn(email, choice);
    assert.doesNotMatch(answer.setCookie!, /Expires|Max-Age/i);
    const session = await stored(secretOf(answer));
    near(session?.endsAt, DAY / 2);
    near(session?.expiresAt, DAY / 2);
  }
  const kept = await signIn(email, true);
  near(new Date(/Expires=([^;]+)/.exec(kept.setCookie!)![1]), 30 * DAY);
  const session = await stored(secretOf(kept));
  near(session?.endsAt, 30 * DAY);
  near(session?.expiresAt, 7 * DAY);
});

test('a login gives new access tokens that work', async () => {
  const { secret, userId } = await signUp();
  const answer = await renew(secret);
  assert.equal(answer.status, 200, answer.text);
  assert.equal(answer.setCookie, null, 'the login itself stays the same');
  assert.equal(answer.body.data.user.id, userId);
  const { accessToken } = answer.body.data;
  assert.equal((await call('checkToken', { token: accessToken })).body.data.userId, userId);
  assert.equal((await call('getWorkspace', { token: accessToken })).status, 200);
});

test('using it starts the 7 days again, but never moves the end', async () => {
  const { email } = await signUp();
  const secret = secretOf(await signIn(email, true));
  const change = (values: object) => Session.updateOne({ tokenHash: hashOf(secret) }, { $set: values });

  await change({ expiresAt: new Date(Date.now() + 3_000) });
  assert.equal((await renew(secret)).status, 200);
  near((await stored(secret))?.expiresAt, 7 * DAY);

  const endsAt = new Date(Date.now() + 2 * DAY);
  await change({ endsAt });
  assert.equal((await renew(secret)).status, 200);
  assert.equal((await stored(secret))?.expiresAt.getTime(), endsAt.getTime());

  await change({ expiresAt: new Date(Date.now() - 1) });
  const ended = await renew(secret);
  assert.equal(ended.status, 401);
  assert.match(ended.body.error.message, /session has ended/i);
});

test('signing out ends this login on the server, and only this one', async () => {
  const { email, secret: elsewhere } = await signUp();
  const secret = secretOf(await signIn(email, true));
  const answer = await call('logout', withLogin(secret));
  assert.equal(answer.status, 200);
  assert.match(answer.setCookie!, /sc_session=;.*Path=\/api\/v1\/auth.*Expires=Thu, 01 Jan 1970/);
  assert.equal(await stored(secret), null);
  assert.equal((await renew(secret)).status, 401, 'a copy of the cookie opens nothing');
  assert.equal((await renew(elsewhere)).status, 200);
  for (const headers of [{}, withLogin(secret).headers, { cookie: 'sc_session=nonsense' }]) {
    assert.equal((await call('logout', { headers })).status, 200, 'signing out twice is fine');
  }
});

test('signing in again in the same browser replaces its login', async () => {
  const { email, secret: old } = await signUp();
  const next = secretOf(await signIn(email, false, withLogin(old).headers));
  assert.equal((await renew(old)).status, 401);
  assert.equal((await renew(next)).status, 200);
  assert.equal((await call('login', { body: { email, password: 'wrong' }, headers: withLogin(next).headers })).status, 401);
  assert.equal((await renew(next)).status, 200, 'a failed attempt ends nothing');
});

test('a new password ends every login made with the old one, even one being made at that moment', async () => {
  const { email, userId, secret } = await signUp();
  const other = secretOf(await signIn(email, true));
  // Someone proves the old password, and only then is it changed
  const late = await checkPassword({ email, password: PASSWORD });
  const token = randomBytes(32).toString('hex');
  await PasswordResetToken.create({ userId, tokenHash: hashOf(token), expiresAt: new Date(Date.now() + DAY), usedAt: null });
  assert.equal((await call('resetPassword', { body: { token, password: 'NewPassword456' } })).status, 200);
  const lateLogin = await startSession(late, true);

  for (const old of [secret, other, lateLogin.token]) assert.equal((await renew(old)).status, 401);
  const fresh = await call('login', { body: { email, password: 'NewPassword456' } });
  assert.equal((await renew(secretOf(fresh))).status, 200);
});

test('a suspended user or workspace gets no new token, and does again when active', async () => {
  const { secret, userId, workspaceId } = await signUp();
  for (const [model, id] of [[User, userId], [Workspace, workspaceId]] as const) {
    const set = (status: string) => (model as typeof User).updateOne({ _id: id }, { $set: { status } });
    await set('suspended');
    const refused = await renew(secret);
    assert.equal(refused.status, 403);
    assert.match(refused.body.error.message, /not active/);
    await set('active');
    assert.equal((await renew(secret)).status, 200);
  }
  await User.deleteOne({ _id: userId });
  assert.equal((await renew(secret)).status, 401);
});

test('another website can neither renew nor sign out', async () => {
  const { secret } = await signUp();
  const { expiresAt } = (await stored(secret))!;
  for (const name of ['renewSession', 'logout'] as const) {
    const answer = await call(name, withLogin(secret, { origin: 'https://evil.example' }));
    assert.equal(answer.status, 403, name);
    assert.equal(answer.setCookie, null);
  }
  assert.equal((await stored(secret))?.expiresAt.getTime(), expiresAt.getTime(), 'nothing was used or ended');
});

test('missing, wrong and foreign cookies open nothing', async () => {
  const { secret } = await signUp();
  const cookies = [undefined, '', 'sc_session=', `sc_session=${'0'.repeat(64)}`, `sc_session=${hashOf(secret)}`, `sc_session=${secret}0`, `xsc_session=${secret}`, `sc_session=${secret.toUpperCase()}`, 'sc_session[$ne]=1'];
  for (const cookie of cookies) {
    assert.equal((await call('renewSession', { headers: cookie === undefined ? {} : { cookie } })).status, 401, String(cookie));
  }
  assert.equal((await renew(secret)).status, 200);
});

test('many renewals at once all work, and none survives signing out', async () => {
  const { secret } = await signUp();
  const answers = await Promise.all(Array.from({ length: 12 }, () => renew(secret)));
  assert.deepEqual([...new Set(answers.map(({ status }) => status))], [200]);
  for (let round = 0; round < 6; round += 1) {
    const { secret: racing } = await signUp();
    const [out, ...renewals] = await Promise.all([call('logout', withLogin(racing)), renew(racing), renew(racing)]);
    assert.equal(out.status, 200);
    assert.ok(renewals.every(({ status }) => status === 200 || status === 401));
    assert.equal(await stored(racing), null, 'a renewal never brings a login back');
    assert.equal((await renew(racing)).status, 401);
  }
});

test('every protected route checks the token before anything else, so repeating a refused request is safe', async () => {
  const first = new Map<string, string>();
  for (const [mount, router] of apiRouters) {
    for (const { route } of router.stack as Array<{ route?: { path: string; stack: Array<{ method: string; name: string }> } }>) {
      const handler = route?.stack[0];
      if (route && handler) first.set(`${handler.method.toUpperCase()} ${`${mount}${route.path}`.replace(/\/$/, '')}`, handler.name);
    }
  }
  const ended = jwt.sign({ sub: new Types.ObjectId().toString() }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: -1 });
  let checked = 0;
  for (const [name, endpoint] of Object.entries(endpoints) as Array<[EndpointName, EndpointContract]>) {
    if (endpoint.access === 'public') continue;
    assert.equal(first.get(`${endpoint.method} ${endpoint.path}`), 'authenticate', name);
    const params = Object.fromEntries([...endpoint.path.matchAll(/:(\w+)/g)].map(([, key]) => [key, new Types.ObjectId().toString()]));
    assert.equal((await call(name, { token: ended, params })).status, 401, name);
    checked += 1;
  }
  assert.ok(checked > 30);
});

test('in production the cookie travels over https only', () => {
  const module = path.join(__dirname, '../utils/session-cookie.js');
  const script = `require(${JSON.stringify(module)}).setSessionCookie({ cookie: (_name, _value, options) => console.log('secure=' + options.secure) }, { token: 't', isKept: false, endsAt: new Date() })`;
  const run = (NODE_ENV: string) => execFileSync(process.execPath, ['-e', script], { env: { ...process.env, ...PRODUCTION_SETTINGS, NODE_ENV } }).toString();
  assert.match(run('production'), /secure=true/);
  assert.match(run('development'), /secure=false/);
});

test('ended logins are removed by MongoDB, and lookups use the index', async () => {
  const indexes = await Session.collection.indexes();
  assert.ok(indexes.some(({ key, expireAfterSeconds }) => key.expiresAt === 1 && expireAfterSeconds === 0));
  assert.ok(indexes.some(({ key, unique }) => key.tokenHash === 1 && unique));
});

test('refused renewals are limited, with an answer that does not mean "signed out"', async () => {
  let status = 0;
  for (let attempt = 0; attempt < 110 && status !== 429; attempt += 1) {
    ({ status } = await call('renewSession'));
  }
  assert.equal(status, 429);
});

test('no login was ever printed', () => {
  const output = printed.join('');
  assert.match(output, /auth\/renew/, 'requests are logged, so this check means something');
  assert.ok(secrets.size > 10);
  for (const secret of secrets) assert.ok(!output.includes(secret));
});
