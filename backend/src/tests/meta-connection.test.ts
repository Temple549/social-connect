/**
 * The Meta connection, from the authorization URL to a saved account, through the
 * real application, database and HTTP. Only graph.facebook.com is replaced.
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import env from '../config/env';
import { closeRedisConnection } from '../config/redis';
import { endpoints } from '../contracts';
import { AdAccount } from '../models/AdAccount';
import { MetaOAuthConnection } from '../models/MetaOAuthConnection';
import { MetaOAuthState } from '../models/MetaOAuthState';
import { SocialAccount } from '../models/SocialAccount';
import { Workspace } from '../models/Workspace';
import { closeAllQueues } from '../queues/queue-factory';
import { decryptToken } from '../services/meta.service';
import { CallResult, createContractClient } from './support/contract-client';
import { FakeMeta } from './support/fake-meta';
import { connectTestDatabase } from './support/test-environment';

const meta = new FakeMeta();
const realFetch = global.fetch;
const PAGE = { id: 'page-1', name: 'Bakery', instagram: { id: 'ig-1', username: 'bakery' } };
const LONG_PAGE_TOKEN = 'secret-page-token-page-1-long';

let server: Server;
let baseUrl: string;
let owner: { token: string; workspaceId: string };
let stranger: { token: string; workspaceId: string };
let output: string[] = [];
const realWrite = process.stdout.write.bind(process.stdout);
const responses: string[] = [];
const contractCall = createContractClient(() => baseUrl);
const call: typeof contractCall = async (...args) => {
  const result = await contractCall(...args);
  responses.push(result.text);
  return result;
};

async function createOwner() {
  const userId = new Types.ObjectId();
  const workspace = await Workspace.create({ name: 'Meta', owner: userId });
  return {
    token: jwt.sign({ sub: userId.toString() }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256' }),
    workspaceId: workspace._id.toString(),
  };
}

async function begin(user = owner, query?: Record<string, string>): Promise<URL> {
  const { status, body } = await call('connectMeta', { token: user.token, query });
  assert.equal(status, 200);
  return new URL(body.data.url);
}
const stateOf = (url: URL) => url.searchParams.get('state')!;

/** Follow Facebook's redirect the way a browser does. */
async function returnFromFacebook(query: Record<string, string>) {
  const response = await realFetch(`${baseUrl}/social-accounts/meta/callback?${new URLSearchParams(query)}`, {
    redirect: 'manual',
  });
  assert.equal(response.status, 302);
  const location = new URL(response.headers.get('location')!);
  return { response, location, result: new URLSearchParams(location.hash.slice(1)) };
}

const complete = (state: string, user = owner, code = 'good-code'): Promise<CallResult> =>
  call('completeMetaConnection', { token: user.token, body: { code, state } });

async function discover(user = owner): Promise<any> {
  const { status, body } = await complete(stateOf(await begin(user)), user);
  assert.equal(status, 200);
  return body.data;
}

const select = (connectionId: string, platform: 'facebook' | 'instagram', pageId = PAGE.id, user = owner) =>
  call('selectSocialAccount', { token: user.token, body: { connectionId, pageId, platform } });

const storedAccount = (filter: object) => SocialAccount.findOne(filter).select('+encryptedAccessToken').lean();

before(async () => {
  await connectTestDatabase('socialconnect_meta_test');
  await SocialAccount.init();
  meta.install();
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
});

beforeEach(async () => {
  meta.reset();
  meta.pages = [PAGE];
  await Promise.all([SocialAccount.deleteMany({}), AdAccount.deleteMany({}), MetaOAuthState.deleteMany({}), MetaOAuthConnection.deleteMany({})]);
  owner = await createOwner();
  stranger = await createOwner();
  output = [];
  responses.length = 0;
  process.stdout.write = ((chunk: string | Uint8Array, ...rest: never[]) => {
    output.push(String(chunk));
    return realWrite(chunk, ...rest);
  }) as typeof process.stdout.write;
});

// Every test also proves that nothing secret was logged or returned.
afterEach(() => {
  process.stdout.write = realWrite;
  const logs = output.join('');
  for (const [place, text] of [['logs', logs], ['responses', responses.join('')]]) {
    for (const secret of ['secret-short', 'secret-long', 'secret-page', 'good-code', 'provider-detail', env.META_APP_SECRET]) {
      assert.ok(!text.includes(secret), `${secret} must not appear in ${place}`);
    }
  }
});

after(async () => {
  meta.uninstall();
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// --- Starting ---------------------------------------------------------------

test('the authorization URL asks for exactly the documented permissions', async () => {
  const url = await begin();
  assert.equal(`${url.origin}${url.pathname}`, `https://www.facebook.com/${env.META_API_VERSION}/dialog/oauth`);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('redirect_uri'), env.META_OAUTH_REDIRECT_URI);
  assert.equal(url.searchParams.get('auth_type'), null);
  assert.deepEqual(url.searchParams.get('scope')!.split(',').sort(), [
    'instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_insights',
    'pages_manage_engagement', 'pages_manage_posts', 'pages_read_engagement', 'pages_read_user_content',
    'pages_show_list', 'read_insights',
  ]);
});

test('declined permissions can be asked for again', async () => {
  assert.equal((await begin(owner, { rerequest: 'true' })).searchParams.get('auth_type'), 'rerequest');
});

test('a Login for Business configuration replaces the permission list', async () => {
  env.META_LOGIN_CONFIG_ID = '1234567890';
  try {
    const url = await begin();
    assert.equal(url.searchParams.get('config_id'), '1234567890');
    assert.equal(url.searchParams.get('scope'), null);
  } finally {
    env.META_LOGIN_CONFIG_ID = undefined;
  }
});

// --- Returning --------------------------------------------------------------

test('Facebook\'s redirect reaches the frontend with the code only in the fragment', async () => {
  const { response, location, result } = await returnFromFacebook({ code: 'good-code', state: 'a.b', extra: 'x' });
  assert.equal(`${location.origin}${location.pathname}`, `${env.FRONTEND_URL}/auth/callback`);
  assert.equal(location.search, '');
  assert.deepEqual(Object.fromEntries(result), { code: 'good-code', state: 'a.b' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(meta.calls.length, 0, 'the redirect alone must not use the code');
});

test('cancelling, denying and failing are told apart without echoing Facebook\'s text', async () => {
  const cancelled = await returnFromFacebook({ error: 'access_denied', error_reason: 'user_denied', error_description: '<script>' });
  assert.deepEqual(Object.fromEntries(cancelled.result), { error: 'denied' });
  const failed = await returnFromFacebook({ error: 'server_error', error_description: 'provider-detail' });
  assert.deepEqual(Object.fromEntries(failed.result), { error: 'failed' });
  assert.deepEqual(Object.fromEntries((await returnFromFacebook({})).result), { error: 'failed' });
});

// --- Success ----------------------------------------------------------------

test('connects a Facebook Page and its Instagram account with long-lived, encrypted tokens', async () => {
  const found = await discover();
  assert.deepEqual(found.missingPermissions, []);
  assert.deepEqual(found.pages, [
    { pageId: 'page-1', pageName: 'Bakery', canPublish: true, instagramAccount: { id: 'ig-1', username: 'bakery', name: null } },
  ]);
  assert.equal(meta.callsTo('/me/accounts')[0].token, 'secret-long-user-token', 'Pages must be read with the long-lived token');

  const facebook = await select(found.connectionId, 'facebook');
  const instagram = await select(found.connectionId, 'instagram');
  assert.equal(facebook.status, 201);
  assert.equal(instagram.status, 201);
  assert.equal(facebook.body.data.platformAccountId, 'page-1');
  assert.equal(instagram.body.data.platformAccountId, 'ig-1');
  for (const { body } of [facebook, instagram]) {
    assert.equal(body.data.status, 'connected');
    assert.equal(body.data.tokenExpiresAt, null, 'a long-lived Page token has no end date');
    assert.ok(body.data.dataAccessExpiresAt);
    assert.ok(body.data.lastCheckedAt);
    assert.deepEqual(body.data.capabilities, { publish: true, comments: true, insights: true });
    assert.deepEqual(body.data.missingPermissions, []);
  }

  const stored = await storedAccount({ platform: 'facebook' });
  assert.equal(stored!.workspace.toString(), owner.workspaceId);
  assert.ok(!JSON.stringify(stored).includes('secret-page'));
  assert.equal(decryptToken(stored!.encryptedAccessToken), LONG_PAGE_TOKEN);

  const pending = await MetaOAuthConnection.findOne({}).select('+encryptedUserAccessToken').lean();
  assert.ok(!JSON.stringify(pending).includes('secret-'));
  const listed = await call('listSocialAccounts', { token: owner.token });
  assert.equal(listed.body.data.length, 2);
  assert.deepEqual((await call('listSocialAccounts', { token: stranger.token })).body.data, []);
});

test('every call made with a user or Page token is signed', async () => {
  const found = await discover();
  await select(found.connectionId, 'instagram');
  const withToken = meta.calls.filter((item) => item.token?.startsWith('secret-'));
  assert.ok(withToken.length >= 4);
  for (const item of withToken) assert.ok(FakeMeta.isSigned(item), item.path);
});

test('connecting and checking work when this machine\'s clock is ahead of Meta\'s', async () => {
  meta.clockAheadSeconds = 12;
  const found = await discover();
  assert.equal((await select(found.connectionId, 'facebook')).status, 201);
  const { body } = await select(found.connectionId, 'instagram');
  const checked = await call('verifySocialAccount', { token: owner.token, params: { accountId: body.data.id } });
  assert.equal(checked.status, 200);
  assert.equal(checked.body.data.status, 'connected');
});

test('reads every page of a long Page list without following links from the response', async () => {
  meta.pages = [1, 2, 3, 4, 5].map((n) => ({ id: `page-${n}`, name: `Page ${n}` }));
  const found = await discover();
  assert.equal(found.pages.length, 5);
  assert.equal(meta.callsTo('/me/accounts').length, 3);
});

// --- Eligibility and permissions -------------------------------------------

test('a person without Pages gets an empty list, not an error', async () => {
  meta.pages = [];
  assert.deepEqual((await discover()).pages, []);
});

test('Page roles decide who can publish, with old and new task names', async () => {
  meta.pages = [
    { id: 'a', name: 'Old role', tasks: ['CREATE_CONTENT'] },
    { id: 'b', name: 'New role', tasks: ['PROFILE_PLUS_CREATE_CONTENT'] },
    { id: 'c', name: 'Full control', tasks: ['PROFILE_PLUS_FULL_CONTROL'] },
    { id: 'd', name: 'Ads only', tasks: ['ADVERTISE'] },
  ];
  const found = await discover();
  assert.deepEqual(found.pages.map((page: any) => page.canPublish), [true, true, true, false]);
  const { body } = await select(found.connectionId, 'facebook', 'd');
  assert.equal(body.data.capabilities.publish, false);
  assert.deepEqual(body.data.missingPermissions, [], 'the role is the problem, not a permission');
});

test('declined permissions are reported per account and capability', async () => {
  meta.scopes = meta.scopes.filter((scope) => !['pages_manage_posts', 'instagram_manage_insights'].includes(scope));
  const found = await discover();
  assert.deepEqual(found.missingPermissions.sort(), ['instagram_manage_insights', 'pages_manage_posts']);
  const facebook = (await select(found.connectionId, 'facebook')).body.data;
  assert.deepEqual(facebook.capabilities, { publish: false, comments: true, insights: true });
  assert.deepEqual(facebook.missingPermissions, ['pages_manage_posts']);
  const instagram = (await select(found.connectionId, 'instagram')).body.data;
  assert.deepEqual(instagram.capabilities, { publish: true, comments: true, insights: false });
  assert.deepEqual(instagram.missingPermissions, ['instagram_manage_insights']);
});

test('a permission granted for other Pages only does not count', async () => {
  meta.granularScopes = [{ scope: 'pages_manage_posts', target_ids: ['another-page'] }, { scope: 'read_insights' }];
  const { body } = await select((await discover()).connectionId, 'facebook');
  assert.deepEqual(body.data.missingPermissions, ['pages_manage_posts']);
});

test('Instagram cannot be connected through a Page without a linked professional account', async () => {
  meta.pages = [{ id: 'page-1', name: 'No Instagram' }];
  const found = await discover();
  assert.equal(found.pages[0].instagramAccount, null);
  assert.equal((await select(found.connectionId, 'instagram')).status, 404);
  assert.equal(await SocialAccount.countDocuments(), 0);
});

test('an Instagram account swapped after discovery is refused', async () => {
  const found = await discover();
  meta.pages = [{ ...PAGE, instagram: { id: 'ig-other', username: 'other' } }];
  assert.equal((await select(found.connectionId, 'instagram')).status, 409);
});

// --- State ------------------------------------------------------------------

test('a state works once', async () => {
  const state = stateOf(await begin());
  assert.equal((await complete(state)).status, 200);
  meta.calls = [];
  assert.equal((await complete(state)).status, 400);
  assert.equal(meta.calls.length, 0);
});

test('of two simultaneous uses of a state, one succeeds', async () => {
  const state = stateOf(await begin());
  const statuses = await Promise.all([complete(state), complete(state)]);
  assert.deepEqual(statuses.map(({ status }) => status).sort(), [200, 400]);
});

test('someone else\'s state is refused, and stays usable by its owner', async () => {
  const state = stateOf(await begin(owner));
  const stolen = await complete(state, stranger);
  assert.equal(stolen.status, 400);
  assert.equal(meta.calls.length, 0, 'the code must not be used');
  assert.equal(await MetaOAuthConnection.countDocuments(), 0);
  assert.equal((await complete(state, owner)).status, 200);
});

test('expired, altered and invented states are refused before contacting Meta', async () => {
  const expired = stateOf(await begin());
  await MetaOAuthState.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  const [payload, signature] = stateOf(await begin()).split('.');
  const altered = `${Buffer.from(Buffer.from(payload, 'base64url').toString().replace('social', 'ads')).toString('base64url')}.${signature}`;
  for (const state of [expired, altered, 'invented', 'a.b', `${payload}.`]) {
    assert.equal((await complete(state)).status, 400, state.slice(0, 10));
  }
  assert.equal(meta.calls.length, 0);
});

test('finishing requires sign-in', async () => {
  const state = stateOf(await begin());
  assert.equal((await call('completeMetaConnection', { body: { code: 'good-code', state } })).status, 401);
  assert.equal((await complete(state)).status, 200);
});

// --- Meta failures ----------------------------------------------------------

test('a refused code creates nothing and can be retried from the start', async () => {
  const result = await complete(stateOf(await begin()), owner, 'expired-code');
  assert.equal(result.status, 400);
  assert.equal(await MetaOAuthConnection.countDocuments(), 0);
  assert.equal((await discover()).pages.length, 1);
});

test('a token issued to another app is refused', async () => {
  meta.tokenAppId = '999';
  assert.equal((await complete(stateOf(await begin()))).status, 400);
  assert.equal(await MetaOAuthConnection.countDocuments(), 0);
});

test('a failed long-lived exchange never falls back to the short-lived token', async () => {
  meta.override = ({ query }) => (query.get('grant_type') === 'fb_exchange_token' ? FakeMeta.error(400, 1) : undefined);
  assert.equal((await complete(stateOf(await begin()))).status, 400);
  assert.equal(await MetaOAuthConnection.countDocuments(), 0);
});

test('outages, bad answers and rate limits have their own statuses', async () => {
  const cases: Array<[number, () => Response]> = [
    [502, () => { throw new TypeError('fetch failed: provider-detail'); }],
    [502, () => { throw new DOMException('timed out', 'TimeoutError'); }],
    [502, () => new Response('<html>provider-detail</html>', { status: 200 })],
    [502, () => FakeMeta.error(500, 2)],
    [429, () => FakeMeta.error(400, 4)],
    [429, () => FakeMeta.error(400, 17)],
  ];
  for (const [expected, reply] of cases) {
    meta.override = undefined;
    const state = stateOf(await begin());
    meta.override = ({ path }) => (path === '/me/accounts' ? reply() : undefined);
    assert.equal((await complete(state)).status, expected);
  }
  assert.equal(await MetaOAuthConnection.countDocuments(), 0);
});

test('one failing Instagram lookup does not hide the other Pages', async () => {
  meta.pages = [PAGE, { id: 'page-2', name: 'Second' }];
  meta.override = ({ path }) => (path === '/ig-1' ? FakeMeta.error(400, 100) : undefined);
  assert.deepEqual((await discover()).pages.map((page: any) => page.instagramAccount), [null, null]);
});

// --- Saving -----------------------------------------------------------------

test('connecting the same account repeatedly, even at once, keeps one record', async () => {
  const { connectionId } = await discover();
  const results = await Promise.all([1, 2, 3, 4].map(() => select(connectionId, 'facebook')));
  assert.ok(results.every(({ status }) => status === 201));
  assert.equal(new Set(results.map(({ body }) => body.data.id)).size, 1);
  assert.equal(await SocialAccount.countDocuments(), 1);
});

test('reconnecting repairs an expired account and keeps its ID', async () => {
  const first = (await select((await discover()).connectionId, 'facebook')).body.data;
  await SocialAccount.updateOne({ _id: first.id }, { $set: { status: 'expired', encryptedAccessToken: 'broken', tokenExpiresAt: new Date(0) } });
  const again = (await select((await discover()).connectionId, 'facebook')).body.data;
  assert.equal(again.id, first.id);
  assert.equal(again.status, 'connected');
  assert.equal(again.tokenExpiresAt, null);
  assert.equal(decryptToken((await storedAccount({ _id: first.id }))!.encryptedAccessToken), LONG_PAGE_TOKEN);
});

test('selection is limited to the owner, the discovered Pages and ten minutes', async () => {
  const { connectionId } = await discover();
  assert.equal((await select(connectionId, 'facebook', PAGE.id, stranger)).status, 404);
  assert.equal((await select(connectionId, 'facebook', 'undiscovered')).status, 404);
  await MetaOAuthConnection.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await select(connectionId, 'facebook')).status, 404);
  assert.equal(await SocialAccount.countDocuments(), 0);
});

// --- Checking later ---------------------------------------------------------

test('checking a connection updates its status and permissions', async () => {
  const { id } = (await select((await discover()).connectionId, 'facebook')).body.data;
  const verify = (user = owner) => call('verifySocialAccount', { token: user.token, params: { accountId: id } });

  meta.scopes = meta.scopes.filter((scope) => scope !== 'read_insights');
  let checked = await verify();
  assert.equal(checked.body.data.status, 'connected');
  assert.equal(checked.body.data.capabilities.insights, false);

  meta.override = () => { throw new TypeError('fetch failed'); };
  assert.equal((await verify()).status, 502);
  assert.equal((await storedAccount({ _id: id }))!.status, 'connected', 'an outage says nothing about the token');

  meta.override = undefined;
  meta.invalidTokens.add(LONG_PAGE_TOKEN);
  checked = await verify();
  assert.equal(checked.body.data.status, 'expired');

  meta.invalidTokens.clear();
  assert.equal((await verify()).body.data.status, 'connected');
  assert.equal((await verify(stranger)).status, 404);
});

test('an account whose token cannot be decrypted asks to be reconnected', async () => {
  const { id } = (await select((await discover()).connectionId, 'facebook')).body.data;
  await SocialAccount.updateOne({ _id: id }, { $set: { encryptedAccessToken: 'AAAA.AAAA.AAAA' } });
  const { status, body } = await call('verifySocialAccount', { token: owner.token, params: { accountId: id } });
  assert.equal(status, 200);
  assert.equal(body.data.status, 'error');
});

test('accounts saved before permissions were recorded are shown as unknown, not broken', async () => {
  await SocialAccount.create({
    workspace: owner.workspaceId, platform: 'facebook', platformAccountId: 'old', accountName: 'Old',
    pageId: 'old', encryptedAccessToken: 'x', status: 'connected',
  });
  const { body } = await call('listSocialAccounts', { token: owner.token });
  assert.equal(body.data[0].capabilities, null);
  assert.deepEqual(body.data[0].missingPermissions, []);
});

// --- Ads --------------------------------------------------------------------

test('the separate ads connection still works and records when its token ends', async () => {
  meta.scopes = ['ads_read'];
  meta.adAccounts = [{ id: 'act_1', name: 'Ads', account_id: '1' }];
  const url = new URL((await call('connectMetaAds', { token: owner.token })).body.data.url);
  assert.equal(url.searchParams.get('scope'), 'ads_read');
  const { body } = await complete(stateOf(url));
  assert.deepEqual(body.data.pages, []);
  assert.deepEqual(body.data.missingPermissions, []);
  assert.equal(meta.callsTo('/me/accounts').length, 0);
  const saved = await call('selectAdAccount', { token: owner.token, body: { connectionId: body.data.connectionId, adAccountId: '1' } });
  assert.equal(saved.status, 201);
  const days = (Date.parse(saved.body.data.tokenExpiresAt) - Date.now()) / 86_400_000;
  assert.ok(days > 55 && days < 61);
});

test('the contract lists the redirect and the signed-in completion separately', () => {
  assert.equal(endpoints.metaCallback.status, 302);
  assert.equal(endpoints.completeMetaConnection.access, 'workspace');
});
