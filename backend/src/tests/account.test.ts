/** The settings: name, workspace, password, other logins, and the confirmation email. */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import bcrypt from 'bcrypt';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { resend } from '../config/resend';
import { closeRedisConnection } from '../config/redis';
import { EmailVerificationToken } from '../models/EmailVerificationToken';
import { PasswordResetToken } from '../models/PasswordResetToken';
import { Session } from '../models/Session';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { closeAllQueues } from '../queues/queue-factory';
import { createContractClient, type CallResult } from './support/contract-client';
import { connectTestDatabase } from './support/test-environment';

const OLD = 'Password123';
const NEW = 'NewPassword456';
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

/** What the email provider was asked to send, and whether it refuses. */
let mails: string[] = [];
let refuses = false;
const realSend = resend.send;

/** Everything printed. Errors go to the second one. */
const printed: string[] = [];
const outputs = [process.stdout, process.stderr];
const realWrites = outputs.map((output) => output.write);

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const secretOf = ({ setCookie }: CallResult) => /sc_session=([a-f0-9]{64})/.exec(setCookie ?? '')?.[1];

interface Login { token: string; secret: string }
interface Person extends Login { email: string; userId: string; workspaceId: string }
const loginOf = (answer: CallResult): Login => {
  const secret = secretOf(answer);
  assert.ok(secret, answer.text);
  return { token: answer.body.data.accessToken, secret };
};
async function signUp(password = OLD): Promise<Person> {
  const email = `account-${new Types.ObjectId()}@example.test`;
  const answer = await call('register', { body: { email, password, firstName: 'Ada', lastName: 'Obi', workspaceName: 'Bakery' } });
  assert.equal(answer.status, 201, answer.text);
  return { ...loginOf(answer), email, userId: answer.body.data.user.id, workspaceId: answer.body.data.workspace.id };
}
/** Called directly where a test signs in with a wrong password: five of those per address and 15 minutes are allowed. */
const signIn = (email: string, password: string, keepSignedIn = false) => call('login', { body: { email, password, keepSignedIn } });
const as = ({ token, secret }: Login) => ({ token, headers: { cookie: `sc_session=${secret}` } });
const renew = async (secret: string) => (await call('renewSession', { headers: { cookie: `sc_session=${secret}` } })).status;
const change = (login: Login, currentPassword: string, newPassword: string) =>
  call('changePassword', { ...as(login), body: { currentPassword, newPassword } });
const account = async (login: Login) => (await call('getAccount', as(login))).body.data;
const isPassword = async (userId: string, password: string) =>
  bcrypt.compare(password, (await User.findById(userId).select('+password'))!.password);

before(async () => {
  outputs.forEach((output, index) => {
    output.write = ((chunk: string | Uint8Array, ...rest: []) => {
      printed.push(chunk.toString());
      return realWrites[index].call(output, chunk, ...rest);
    }) as typeof output.write;
  });
  resend.send = async ({ text }) => {
    mails.push(text);
    if (refuses) throw new Error('Failed to send email: You can only send testing emails to your own email address.');
  };
  await connectTestDatabase('socialconnect_account_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Session, User, Workspace, PasswordResetToken, EmailVerificationToken].map((model) => (model as typeof User).init()));
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
});

after(async () => {
  outputs.forEach((output, index) => { output.write = realWrites[index]; });
  resend.send = realSend;
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('a new name is saved without spaces around it, for this user only', async () => {
  const [ada, ben] = [await signUp(), await signUp()];
  const answer = await call('updateAccount', { ...as(ada), body: { firstName: '  Adaeze ', lastName: "O'Brien-Obi" } });
  assert.deepEqual([answer.status, answer.body.data.firstName, answer.body.data.lastName], [200, 'Adaeze', "O'Brien-Obi"]);
  assert.equal((await account(ada)).user.firstName, 'Adaeze');
  assert.equal((await signIn(ada.email, OLD)).body.data.user.firstName, 'Adaeze');
  assert.equal((await account(ben)).user.firstName, 'Ada');

  for (const body of [{ firstName: ' ', lastName: 'Obi' }, { firstName: 'x'.repeat(21), lastName: 'Obi' }, { firstName: 'Ada' }]) {
    assert.equal((await call('updateAccount', { ...as(ada), body })).status, 400, JSON.stringify(body));
  }
  // Nothing else can be slipped in
  const sneaky = { firstName: 'Ada', lastName: 'Obi', email: ben.email, status: 'suspended', emailVerified: true };
  await call('updateAccount', { ...as(ada), body: sneaky });
  const { user, emailVerified } = await account(ada);
  assert.deepEqual([user.email, user.status, emailVerified], [ada.email, 'active', false]);
});

test('the workspace gets a new name or a new zone, and what is not sent stays', async () => {
  const [ada, ben] = [await signUp(), await signUp()];
  const update = (body: unknown) => call('updateWorkspace', { ...as(ada), body });
  assert.equal((await update({ name: ' Mama Bakes ' })).body.data.name, 'Mama Bakes');
  assert.equal((await update({ timeZone: 'Africa/Lagos' })).body.data.name, 'Mama Bakes');
  const { data } = (await update({ name: 'Bakes' })).body;
  assert.deepEqual([data.name, data.timeZone], ['Bakes', 'Africa/Lagos']);
  for (const body of [{}, { name: ' ' }, { name: 'x'.repeat(101) }, { name: 'Good', timeZone: 'Nowhere' }]) {
    assert.equal((await update(body)).status, 400, JSON.stringify(body));
  }
  await update({ name: 'Bakes', status: 'suspended', owner: ben.userId });
  const stored = (await Workspace.findById(ada.workspaceId))!;
  assert.deepEqual([stored.name, stored.status, stored.owner.toString()], ['Bakes', 'active', ada.userId]);
  assert.equal((await Workspace.findById(ben.workspaceId))!.name, 'Bakery');
});

test('changing the password keeps this browser and ends all others, on every device', async () => {
  const ada = await signUp();
  const ben = await signUp();
  const phone = loginOf(await signIn(ada.email, OLD, true));
  const kept = loginOf(await signIn(ada.email, OLD, true));
  const before = (await Session.findOne({ tokenHash: hashOf(kept.secret) }))!;
  assert.equal((await account(kept)).otherLogins, 2);

  const answer = await change(kept, OLD, NEW);
  assert.equal(answer.status, 200, answer.text);
  const secret = secretOf(answer)!;
  assert.ok(secret && secret !== kept.secret, 'a copy of the old secret must not go on working');
  assert.match(answer.setCookie!, /HttpOnly/);
  assert.match(answer.setCookie!, /Expires=/, 'still kept after closing the browser');
  assert.deepEqual([await renew(secret), await renew(kept.secret), await renew(phone.secret), await renew(ada.secret)], [200, 401, 401, 401]);
  const after = (await Session.findOne({ tokenHash: hashOf(secret) }))!;
  assert.equal(after.endsAt.getTime(), before.endsAt.getTime(), 'it does not last longer than before');
  assert.equal((await account({ ...kept, secret })).otherLogins, 0);

  assert.deepEqual([await isPassword(ada.userId, NEW), await isPassword(ada.userId, OLD)], [true, false]);
  assert.equal((await signIn(ada.email, NEW)).status, 200);
  assert.equal(await renew(ben.secret), 200, 'nobody else is affected');
});

test('a login that ends with the browser still does after a new password', async () => {
  const ada = await signUp();
  assert.doesNotMatch((await change(ada, OLD, NEW)).setCookie!, /Expires=/);
});

test('a wrong current password changes nothing, signs nobody out, and is limited', async () => {
  const [ada, ben] = [await signUp(), await signUp()];
  const phone = loginOf(await signIn(ada.email, OLD));
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const answer = await change(ada, `wrong-${attempt}`, NEW);
    assert.equal(answer.status, 400, 'a 401 would send the user to the login page');
    assert.equal(answer.body.error.data.fields.currentPassword, 'This is not your current password.');
    assert.equal(answer.setCookie, null);
  }
  assert.equal((await change(ada, OLD, NEW)).status, 429, 'also with the right one, or guessing would show it');
  assert.equal(await isPassword(ada.userId, OLD), true);
  assert.deepEqual([await renew(ada.secret), await renew(phone.secret)], [200, 200]);
  assert.equal((await change(ben, OLD, NEW)).status, 200, 'the limit is per user');
});

test('an unsuitable new password is refused and does not count as an attempt', async () => {
  const ada = await signUp();
  const unsuitable = [OLD, 'short', '', 'x'.repeat(73), 'é'.repeat(37), '😀'.repeat(19)];
  for (const password of unsuitable) {
    const answer = await change(ada, OLD, password);
    assert.equal(answer.status, 400, password);
    assert.ok(answer.body.error.data.fields.newPassword, answer.text);
  }
  assert.equal((await change(ada, '', NEW)).status, 400);
  assert.equal((await change(ada, OLD, '😀'.repeat(18))).status, 200, 'exactly 72 bytes');
  assert.equal((await signIn(ada.email, '😀'.repeat(18))).status, 200);
});

test('longer passwords from before still work, and new ones cannot be longer than what counts', async () => {
  const long = 'x'.repeat(86);
  const ada = await signUp();
  await User.updateOne({ _id: ada.userId }, { $set: { password: await bcrypt.hash(long, 4) } });
  const login = loginOf(await signIn(ada.email, long));
  assert.equal((await change(login, long, NEW)).status, 200);

  const names = { firstName: 'A', lastName: 'B', workspaceName: 'C' };
  assert.equal((await call('register', { body: { email: 'long@example.test', password: long, ...names } })).status, 400);
  assert.equal((await call('resetPassword', { body: { token: 'a'.repeat(64), password: long } })).status, 400);
});

test('of two changes at the same moment one wins, and nothing is left half done', async () => {
  const ada = await signUp();
  const phone = loginOf(await signIn(ada.email, OLD));
  const answers = await Promise.all([change(ada, OLD, 'FirstPassword1'), change(phone, OLD, 'SecondPassword2')]);
  const won = answers.findIndex(({ status }) => status === 200);
  // The other one was told: changed meanwhile, or the old password is wrong by then
  assert.ok(won >= 0 && [400, 409].includes(answers[1 - won].status), answers.map(({ status }) => status).join());
  assert.equal(await isPassword(ada.userId, ['FirstPassword1', 'SecondPassword2'][won]), true);
  assert.equal(await renew(secretOf(answers[won])!), 200);
  assert.equal(await renew([phone, ada][won].secret), 401);
  assert.equal(await Session.countDocuments({ user: ada.userId }), 1);
});

test('if ending the other logins fails, the password stays as it was', async () => {
  const ada = await signUp();
  const phone = loginOf(await signIn(ada.email, OLD));
  const real = Session.deleteMany;
  Session.deleteMany = (() => { throw new Error('database trouble'); }) as unknown as typeof real;
  try {
    assert.equal((await change(ada, OLD, NEW)).status, 500);
  } finally {
    Session.deleteMany = real;
  }
  assert.equal(await isPassword(ada.userId, OLD), true);
  assert.deepEqual([await renew(ada.secret), await renew(phone.secret)], [200, 200]);
});

test('an unused "Forgot password" link stops working when the password is changed', async () => {
  const [ada, ben] = [await signUp(), await signUp()];
  const linkFor = async (userId: string) => {
    const token = randomBytes(32).toString('hex');
    await PasswordResetToken.create({ userId, tokenHash: hashOf(token), expiresAt: new Date(Date.now() + 60_000), usedAt: null });
    return token;
  };
  const [adas, bens] = [await linkFor(ada.userId), await linkFor(ben.userId)];
  assert.equal((await change(ada, OLD, NEW)).status, 200);
  assert.equal((await call('resetPassword', { body: { token: adas, password: 'Stolen12345' } })).status, 401);
  assert.equal(await isPassword(ada.userId, NEW), true);
  assert.equal((await call('resetPassword', { body: { token: bens, password: 'Wanted12345' } })).status, 200);
});

test('signing out the others keeps this browser and the password', async () => {
  const [ada, ben] = [await signUp(), await signUp()];
  const phone = loginOf(await signIn(ada.email, OLD, true));
  const answer = await call('signOutOthers', as(ada));
  const secret = secretOf(answer)!;
  assert.deepEqual([await renew(secret), await renew(ada.secret), await renew(phone.secret), await renew(ben.secret)], [200, 401, 401, 200]);
  assert.equal((await account({ ...ada, secret })).otherLogins, 0);
  assert.equal(await isPassword(ada.userId, OLD), true);
});

test('without its own login, a browser ends all of them and gets none', async () => {
  const [ada, ben] = [await signUp(), await signUp()];
  // Not a way to take over the login of somebody else
  for (const secret of ['0'.repeat(64), ben.secret]) {
    const login = loginOf(await signIn(ada.email, OLD));
    const answer = await call('signOutOthers', as({ token: ada.token, secret }));
    assert.deepEqual([answer.status, answer.setCookie], [200, null]);
    assert.equal(await renew(login.secret), 401);
  }
  assert.equal(await renew(ben.secret), 200);
});

test('only logins that still work are counted', async () => {
  const ada = await signUp();
  const make = (extra: object) => Session.create({
    user: ada.userId, tokenHash: randomBytes(8).toString('hex'), passwordMark: 'x', isKept: true, endsAt: new Date(Date.now() + 1e6), expiresAt: new Date(Date.now() + 1e6), ...extra,
  });
  const { passwordMark } = (await Session.findOne({ user: ada.userId }))!;
  await make({});
  await make({ passwordMark, expiresAt: new Date(Date.now() - 1_000) });
  assert.equal((await account(ada)).otherLogins, 0);
  await make({ passwordMark });
  assert.equal((await account(ada)).otherLogins, 1);
});

test('a suspended user can change nothing', async () => {
  const ada = await signUp();
  await User.updateOne({ _id: ada.userId }, { $set: { status: 'suspended' } });
  const names = { firstName: 'New', lastName: 'Name' };
  const answers = [await call('getAccount', as(ada)), await call('updateAccount', { ...as(ada), body: names }), await change(ada, OLD, NEW), await call('signOutOthers', as(ada))];
  assert.deepEqual(answers.map(({ status }) => status), [403, 403, 403, 403]);
  assert.deepEqual([await isPassword(ada.userId, OLD), (await User.findById(ada.userId))!.firstName], [true, 'Ada']);
});

test('"sent" is said only if the email was accepted, and not without end', async () => {
  const ada = await signUp();
  const again = () => call('resendVerification', as(ada));
  mails = [];
  refuses = true;
  const refused = await again();
  assert.deepEqual([refused.status, refused.body.error.message], [502, 'The email could not be sent. Please try again later.']);
  assert.doesNotMatch(refused.text, /testing emails|Resend/, 'the provider keeps its words to itself');
  refuses = false;
  assert.equal((await again()).status, 200);
  const link = /token=([a-f0-9]{64})/.exec(mails.at(-1)!)![1];
  assert.equal((await account(ada)).emailVerified, false);
  assert.equal((await call('verifyEmail', { body: { token: link } })).status, 200);
  assert.equal((await account(ada)).emailVerified, true);

  mails = [];
  const done = await again();
  assert.deepEqual([done.status, done.body.data.message, mails.length], [200, 'Your email is already verified.', 0]);
  assert.equal((await again()).status, 429);
});

test('registering works although the confirmation email is refused', async () => {
  refuses = true;
  try {
    assert.equal((await account(await signUp())).emailVerified, false);
  } finally {
    refuses = false;
  }
});

test('no address, password or login was printed', () => {
  const text = printed.join('');
  assert.match(text, /Failed to send verification email/, 'errors were looked at too');
  for (const secret of ['@example.test', OLD, NEW, 'wrong-1', 'sc_session=']) assert.ok(!text.includes(secret), secret);
});
