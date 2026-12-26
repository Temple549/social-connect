/**
 * What only matters on a public server: who is counted as one visitor, wrong settings, stopping
 * without losing anything, and reports about problems. Real API, MongoDB and Redis.
 */
Object.assign(process.env, { REDIS_DB: '5', TRUSTED_PROXIES: '1', ALERT_EMAIL: 'owner@mamabakes.test' });
import { rateLimitConfig } from '../config/rate-limits';
rateLimitConfig.newAccountsPerHour = 3;
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { log } from '../config/logger';
import { productionProblems } from '../config/production-settings';
import { closeRedisConnection, getRedisClient, isRedisConnected } from '../config/redis';
import { resend, type SendEmailOptions } from '../config/resend';
import { createQueue, createWorker } from '../queues/queue-factory';
import { errorReportConfig, reportBeforeEnding, sendErrorReport, startErrorReports, stopErrorReports, withoutDetails } from '../services/error-report.service';
import { shutdownConfig, shutDown } from '../shutdown';
import { visitorOf } from '../utils/client-address';
import { PRODUCTION_SETTINGS } from './support/production-settings';
import { connectTestDatabase } from './support/test-environment';

let server: Server;
let baseUrl: string;
const listen = async (target: Server) => {
  target.listen(0, '127.0.0.1');
  await new Promise((resolve) => target.once('listening', resolve));
  return `http://127.0.0.1:${(target.address() as { port: number }).port}`;
};
/** As the proxy of a web host sends it: the address it saw comes last. */
const post = (path: string, body: object, forwarded: string) =>
  fetch(`${baseUrl}/api/v1${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwarded }, body: JSON.stringify(body) });
const signIn = (visitor: string, email = 'ada@example.test', password = 'wrong-password') => post('/auth/login', { email, password }, visitor);
async function statuses(count: number, ask: () => Promise<Response>): Promise<number[]> {
  const seen: number[] = [];
  for (let n = 0; n < count; n += 1) seen.push((await ask()).status);
  return seen;
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

before(async () => {
  await connectTestDatabase('socialconnect_public_test');
  await mongoose.connection.dropDatabase();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
beforeEach(async () => {
  await (await getRedisClient()).flushdb();
});
after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await closeRedisConnection();
  await mongoose.disconnect();
});

// --- Limits -------------------------------------------------------------------

test('who counts as one visitor', () => {
  const table: Array<[string | undefined, string]> = [
    ['102.89.1.2', '102.89.1.2'],
    ['::ffff:102.89.1.2', '102.89.1.2'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::1', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    [undefined, 'unknown'],
  ];
  for (const [ip, visitor] of table) assert.equal(visitorOf(ip), visitor, String(ip));
});

test('visitors behind one proxy are counted apart, and a made-up header helps nobody', async () => {
  assert.deepEqual(await statuses(6, () => signIn('102.89.1.1')), [401, 401, 401, 401, 401, 429]);
  assert.equal((await signIn('102.89.1.2')).status, 401, 'somebody else');
  // The visitor writes an address into the header himself; the proxy adds the real one behind it
  assert.equal((await signIn('9.9.9.9, 102.89.1.1')).status, 429);
});

test('a mistake of one does not lock out others with the same address, but guessing has an end', async () => {
  await statuses(6, () => signIn('102.89.1.1', 'ada@example.test'));
  assert.equal((await signIn('102.89.1.1', ' ADA@example.test ')).status, 429, 'the same account, written differently');
  assert.equal((await signIn('102.89.1.1', 'ben@example.test')).status, 401);
  let n = 0;
  const all = await statuses(50, () => signIn('102.89.1.1', `person${(n += 1)}@example.test`));
  assert.equal(all.at(-1), 429, 'many accounts from one address');
  assert.ok(all.indexOf(429) >= 40, String(all.indexOf(429)));
  const keys = await (await getRedisClient()).keys('*');
  assert.ok(keys.length > 0 && !keys.some((key) => /ada|ben|@/.test(key)), 'no email addresses in Redis');
});

test('the count is in Redis and has an end, so it survives a restart and does not stay for ever', async () => {
  await statuses(5, () => signIn('102.89.1.3'));
  const redis = await getRedisClient();
  const keys = await redis.keys(`${rateLimitConfig.prefix}:*`);
  assert.equal(keys.length, 2);
  for (const key of keys) {
    const wait = await redis.pttl(key);
    assert.ok(wait > 14 * 60_000 && wait <= 15 * 60_000, `${key} ${wait}`);
  }
  const refused = await signIn('102.89.1.3');
  assert.equal(refused.status, 429);
  const retryAfter = Number(refused.headers.get('retry-after'));
  assert.ok(retryAfter > 14 * 60 && retryAfter <= 15 * 60, String(retryAfter));
  // Its time is over
  await Promise.all(keys.map((key) => redis.pexpire(key, 1)));
  await pause(20);
  assert.equal((await signIn('102.89.1.3')).status, 401);
});

test('signing in correctly never counts, also when the time of the count ends meanwhile', async () => {
  const person = { email: `ok-${new Types.ObjectId()}@example.test`, password: 'Password123' };
  assert.equal((await post('/auth/register', { ...person, firstName: 'O', lastName: 'K', workspaceName: 'Ok' }, '102.89.1.4')).status, 201);
  assert.deepEqual(new Set(await statuses(12, () => signIn('102.89.1.4', person.email, person.password))), new Set([200]));
  await pause(50);
  const redis = await getRedisClient();
  const values = await Promise.all((await redis.keys(`${rateLimitConfig.prefix}:sign-in*`)).map(async (key) => [await redis.get(key), (await redis.pttl(key)) > 0]));
  assert.deepEqual(values, values.map(() => ['0', true]));

  // The time of the count ends while the request runs. Taking back must not leave a count without an end
  const real = redis.eval;
  redis.eval = (async (...values: Parameters<typeof redis.eval>) => {
    const answer = await real.apply(redis, values);
    if (String(values[0]).includes('INCR')) await redis.flushdb();
    return answer;
  }) as typeof redis.eval;
  try {
    assert.equal((await signIn('102.89.1.4', person.email, person.password)).status, 200);
    await pause(50);
  } finally {
    redis.eval = real;
  }
  assert.deepEqual(await redis.keys(`${rateLimitConfig.prefix}:*`), []);
});

test('new accounts are limited per address, because each sends an email', async () => {
  const create = (visitor: string) =>
    post('/auth/register', { email: `n-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'N', lastName: 'N', workspaceName: 'N' }, visitor);
  assert.deepEqual(await statuses(4, () => create('102.89.1.5')), [201, 201, 201, 429]);
  assert.equal((await create('102.89.1.6')).status, 201);
});

test('website and mobile app share their limits, so nobody gets a second set by changing over', async () => {
  const create = (path: string) =>
    post(path, { email: `m-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'M', lastName: 'M', workspaceName: 'M' }, '102.89.2.1');
  assert.deepEqual([(await create('/auth/register')).status, (await create('/mobile/auth/register')).status, (await create('/auth/register')).status], [201, 201, 201]);
  assert.equal((await create('/mobile/auth/register')).status, 429);

  await statuses(5, () => signIn('102.89.2.2'));
  const inApp = await post('/mobile/auth/login', { email: 'ada@example.test', password: 'wrong-password' }, '102.89.2.2');
  assert.equal(inApp.status, 429);
});

test('without Redis nobody is locked out, and nothing is unlimited', async () => {
  await closeRedisConnection();
  assert.equal(isRedisConnected(), false);
  assert.deepEqual(await statuses(6, () => signIn('102.89.1.7')), [401, 401, 401, 401, 401, 429]);
  // Connected, but it does not answer
  const redis = await getRedisClient();
  const real = redis.eval;
  redis.eval = (() => new Promise(() => undefined)) as unknown as typeof redis.eval;
  rateLimitConfig.redisTimeoutMs = 20;
  try {
    assert.deepEqual(await statuses(6, () => signIn('102.89.1.8')), [401, 401, 401, 401, 401, 429]);
  } finally {
    redis.eval = real;
    rateLimitConfig.redisTimeoutMs = 500;
  }
});

// --- Settings -----------------------------------------------------------------

const good = PRODUCTION_SETTINGS;

test('settings of a public server: what is right passes, everything wrong is named, no value is shown', () => {
  assert.deepEqual(productionProblems(good), []);
  assert.deepEqual(productionProblems({ ...good, MAIL_FROM: 'hello@mamabakes.com', TRUSTED_PROXIES: '0' }), []);
  const table: Array<[Partial<Record<keyof typeof good, string>>, RegExp]> = [
    [{ JWT_ACCESS_SECRET: 'generate-a-secure-random-string-now' }, /JWT_ACCESS_SECRET still has the value from the example/],
    [{ JWT_ACCESS_SECRET: 'too-short' }, /JWT_ACCESS_SECRET must have at least 32/],
    [{ META_APP_SECRET: 'your-app-secret' }, /META_APP_SECRET still has/],
    [{ MAIL_FROM: ' ' }, /MAIL_FROM is missing/],
    [{ MAIL_FROM: 'Sorowave <onboarding@resend.dev>' }, /MAIL_FROM still has/],
    [{ MAIL_FROM: 'Sorowave' }, /MAIL_FROM must be an email address/],
    [{ ALERT_EMAIL: 'me' }, /ALERT_EMAIL must be one email address/],
    [{ TRUSTED_PROXIES: 'true' }, /TRUSTED_PROXIES must be the number/],
    [{ MONGODB_URI: 'mongodb+srv://social:Zx81-long-and-random@cluster0.abcde.mongodb.net/?retryWrites=true' }, /MONGODB_URI must name the database/],
    [{ MONGODB_URI: 'mongodb+srv://social:short@cluster0.abcde.mongodb.net/socialconnect' }, /MONGODB_URI needs a user with a password of at least 12/],
    [{ MONGODB_URI: 'mongodb://cluster0.abcde.mongodb.net/socialconnect' }, /MONGODB_URI needs a user/],
    [{ FRONTEND_URL: 'http://app.mamabakes.com' }, /FRONTEND_URL must be the https address/],
    [{ FRONTEND_URL: 'https://app.mamabakes.com/' }, /FRONTEND_URL must be the https address/],
    [{ META_OAUTH_REDIRECT_URI: 'https://api.mamabakes.com/callback' }, /META_OAUTH_REDIRECT_URI must be/],
    [{ META_OAUTH_REDIRECT_URI: 'https://api.other.com/api/v1/social-accounts/meta/callback' }, /same main domain/],
    [{ FRONTEND_URL: 'https://web.up.railway.app', META_OAUTH_REDIRECT_URI: 'https://api.up.railway.app/api/v1/social-accounts/meta/callback' }, /same main domain/],
  ];
  for (const [change, expected] of table) {
    const problems = productionProblems({ ...good, ...change });
    assert.equal(problems.length, 1, `${JSON.stringify(change)}: ${problems.join(' | ')}`);
    assert.match(problems[0], expected);
    const [value] = Object.values(change);
    if (value.trim().length > 4) assert.ok(!problems[0].includes(value.trim()), 'the value is not shown');
  }
  assert.equal(productionProblems({}).length, 15, 'everything at once');
});

/** Start a program with these settings only. */
async function startWith(settings: Record<string, string>, program: string) {
  const { PATH = '', SystemRoot = '' } = process.env;
  const child = spawn(process.execPath, ['-e', program], { cwd: join(__dirname, '..'), env: { PATH, SystemRoot, DOTENV_CONFIG_PATH: 'none', ...settings } });
  let output = '';
  child.stdout.on('data', (part) => { output += part; });
  child.stderr.on('data', (part) => { output += part; });
  const code = await new Promise((resolve) => child.on('close', resolve));
  return { code, output };
}

test('the server does not start with wrong settings, nor with an unknown mode', async () => {
  const wrong = await startWith({ ...good, MAIL_FROM: '', JWT_ACCESS_SECRET: 'too-short' }, "require('./config/env')");
  assert.notEqual(wrong.code, 0);
  assert.match(wrong.output, /MAIL_FROM is missing/);
  assert.match(wrong.output, /JWT_ACCESS_SECRET must have/);
  assert.doesNotMatch(wrong.output, /too-short|Zx81|aaaaaaaa/);
  const mistyped = await startWith({ ...good, NODE_ENV: 'prod' }, "require('./config/env')");
  assert.notEqual(mistyped.code, 0);
  assert.match(mistyped.output, /NODE_ENV must be development, test or production/);
});

test('a public server hides its technical pages and does not say what it is made of', async () => {
  const program = `const s=require('./app').default.listen(0,'127.0.0.1',async()=>{const b='http://127.0.0.1:'+s.address().port;
    const all=[];for(const [m,p] of [['GET','/api-docs/'],['GET','/api-docs.json'],['GET','/'],['POST','/'],['GET','/api/v1/content']]){const r=await fetch(b+p,{method:m});all.push(r.status)}
    const r=await fetch(b+'/',{headers:{origin:'http://localhost:3000'}});console.log('SEEN '+JSON.stringify({all,by:r.headers.get('x-powered-by'),hsts:!!r.headers.get('strict-transport-security'),other:r.headers.get('access-control-allow-origin')}));process.exit(0)})`;
  const { output } = await startWith(good, program);
  assert.deepEqual(JSON.parse(/SEEN (.*)/.exec(output)?.[1] ?? 'null'), { all: [404, 404, 404, 404, 401], by: null, hsts: true, other: null }, output.slice(-500));
});

// --- Reports ------------------------------------------------------------------

let emails: SendEmailOptions[] = [];
let mailFails = false;
const realSend = resend.send;
const withReports = async (work: () => Promise<void>) => {
  emails = [];
  mailFails = false;
  resend.send = async (options) => {
    if (mailFails) throw new Error('The email service is away');
    emails.push(options);
  };
  Object.assign(errorReportConfig, { collectMs: 60_000, intervalMs: 3_600_000, retryMs: 600_000 });
  startErrorReports();
  try {
    await work();
  } finally {
    stopErrorReports();
    resend.send = realSend;
  }
};
afterEach(() => stopErrorReports());

test('the same problem a thousand times is one line in one email', () =>
  withReports(async () => {
    for (let n = 0; n < 1_000; n += 1) log.error('GET /api/v1/content/6b2f42c7979b2493d34b0380 500', { errorMessage: 'Internal server error.' });
    log.error('Queue error', { error: 'connect ECONNREFUSED' });
    log.warn('Not a problem');
    assert.equal(await sendErrorReport(), true);
    assert.equal(emails.length, 1);
    const [{ to, subject, text }] = emails;
    assert.deepEqual([to, subject], [[{ email: 'owner@mamabakes.test' }], 'Sorowave: 2 problems']);
    assert.match(text, /1000 × GET \/api\/v1\/content\/\(id\) 500: Internal server error\./);
    assert.match(text, /1 × Queue error: connect ECONNREFUSED/);
    assert.doesNotMatch(text, /Not a problem/);
    assert.equal(await sendErrorReport(), false, 'nothing is left');
  }));

test('nothing of a person and no secret gets into a report', () => {
  const secret = 'EAAB'.padEnd(120, 'x9');
  const cleaned = withoutDetails(`mongodb+srv://social:geheim@host/db failed for ada@example.test with ${secret} at /callback?code=abc123&x=1`);
  for (const part of ['geheim', 'ada@', 'EAAB', 'abc123']) assert.ok(!cleaned.includes(part), cleaned);
  assert.equal(withoutDetails('GET /api/v1/social-accounts/meta/accounts 502'), 'GET /api/v1/social-accounts/meta/accounts 502');
  assert.ok(withoutDetails('word '.repeat(500)).length <= 300);
});

test('at most one report an hour, by all servers together; the rest waits', () =>
  withReports(async () => {
    log.error('First');
    assert.equal(await sendErrorReport(), true);
    log.error('Second');
    assert.equal(await sendErrorReport(), false);
    // Another server, which knows nothing of the first report
    stopErrorReports();
    startErrorReports();
    log.error('Third');
    assert.equal(await sendErrorReport(), false);
    await (await getRedisClient()).flushdb();
    assert.equal(await sendErrorReport(), true);
    assert.deepEqual(emails.map(({ text }) => /1 × (\w+)/.exec(text)?.[1]), ['First', 'Third']);
  }));

test('a report that cannot be sent is kept, tried later, and causes no new one', () =>
  withReports(async () => {
    mailFails = true;
    log.error('Broken');
    assert.equal(await sendErrorReport(), false);
    errorReportConfig.retryMs = 5;
    stopErrorReports();
    startErrorReports();
    log.error('Broken');
    log.error('Broken');
    assert.equal(await sendErrorReport(), false);
    await pause(10);
    mailFails = false;
    assert.equal(await sendErrorReport(), true);
    assert.equal(emails.length, 1);
    assert.match(emails[0].text, /2 × Broken/);
    assert.doesNotMatch(emails[0].text, /could not be sent/);
  }));

test('many kinds of problems do not make an endless email, and it is sent by itself', () =>
  withReports(async () => {
    errorReportConfig.collectMs = 10;
    for (let n = 0; n < 30; n += 1) log.error(`Problem number ${n}`);
    await pause(150);
    assert.equal(emails.length, 1);
    assert.equal(emails[0].text.match(/1 × Problem/g)?.length, 20);
    assert.match(emails[0].text, /10 × other problems/);
  }));

test('before an unexpected end the report is tried, but nobody waits for it long', () =>
  withReports(async () => {
    log.error('The server stopped');
    errorReportConfig.crashTimeoutMs = 30;
    resend.send = () => new Promise(() => undefined);
    const start = Date.now();
    await reportBeforeEnding();
    assert.ok(Date.now() - start < 500);
  }));

// --- Stopping. These come last, because they close the connections ----------------

const reconnect = async () => {
  await connectTestDatabase('socialconnect_public_test');
  await getRedisClient();
};

test('stopping: running requests and jobs finish, new ones are not taken', async () => {
  let finishRequest!: () => void;
  const slow = createServer((_req, res) => { finishRequest = () => res.end('done'); });
  const address = await listen(slow);
  const events: string[] = [];
  const running = fetch(address).then((answer) => answer.text()).then((text) => { events.push(`answer ${text}`); });
  createWorker('stopping-test', async () => {
    events.push('job began');
    await pause(400);
    await mongoose.connection.db!.admin().ping();
    events.push('job finished');
  });
  await createQueue('stopping-test').add('slow', {});
  while (!events.includes('job began') || !finishRequest) await pause(5);

  const stopping = shutDown(slow).then((isFinished) => { events.push(`stopped ${isFinished}`); });
  await pause(30);
  await assert.rejects(fetch(address), 'no new requests');
  finishRequest();
  await Promise.all([running, stopping]);
  assert.deepEqual(events, ['job began', 'answer done', 'job finished', 'stopped true']);
  assert.deepEqual([mongoose.connection.readyState, isRedisConnected()], [0, false]);
  await reconnect();
});

test('stopping: what never finishes is cut off, and the end comes in any case', async () => {
  Object.assign(shutdownConfig, { requestsMs: 50, totalMs: 1_500 });
  const hanging = createServer(() => undefined);
  const address = await listen(hanging);
  const request = fetch(address).then(() => 'answered', () => 'cut off');
  await pause(30);
  let start = Date.now();
  assert.equal(await shutDown(hanging), true);
  assert.equal(await request, 'cut off');
  assert.ok(Date.now() - start < 1_400);
  await reconnect();

  shutdownConfig.totalMs = 200;
  let release!: () => void;
  let hasBegun = false;
  createWorker('endless-test', () => new Promise<void>((resolve) => { release = resolve; hasBegun = true; }));
  await createQueue('endless-test').add('endless', {});
  while (!hasBegun) await pause(5);
  start = Date.now();
  assert.equal(await shutDown(undefined), false);
  assert.ok(Date.now() - start < 1_000);
  release();
  while (mongoose.connection.readyState !== 0) await pause(10);
  await reconnect();
});
