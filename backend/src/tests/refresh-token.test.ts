import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';
import { Types } from 'mongoose';
import { IRefreshToken, RefreshToken } from '../models/RefreshToken';
import { User } from '../models/User';
import { createMetaOAuthState } from '../services/meta.service';
import { MetaOAuthState } from '../models/MetaOAuthState';
import {
  issueRefreshToken,
  refreshSession,
  revokeSession,
  ROTATION_GRACE_MS,
} from '../services/refresh-token.service';

const userId = new Types.ObjectId();
const original = {
  create: RefreshToken.create,
  findOne: RefreshToken.findOne,
  findOneAndUpdate: RefreshToken.findOneAndUpdate,
  updateMany: RefreshToken.updateMany,
  findById: User.findById,
  stateCreate: MetaOAuthState.create,
};

let store: IRefreshToken[] = [];
let userStatus = 'active';

function matches(filter: any): IRefreshToken | undefined {
  return store.find((doc) =>
    doc.tokenHash === filter.tokenHash &&
    (!('revokedAt' in filter) || !doc.revokedAt) &&
    (!('rotatedAt' in filter) || !doc.rotatedAt) &&
    (!filter.expiresAt || doc.expiresAt > filter.expiresAt.$gt)
  );
}

beforeEach(() => {
  store = [];
  userStatus = 'active';
  (RefreshToken as any).create = async (doc: IRefreshToken) => {
    store.push({ ...doc });
  };
  (RefreshToken as any).findOne = (filter: any) => ({ lean: async () => matches(filter) ?? null });
  (RefreshToken as any).findOneAndUpdate = (filter: any, update: any) => ({
    lean: async () => {
      const doc = matches(filter);
      return doc ? Object.assign(doc, update.$set) : null;
    },
  });
  (RefreshToken as any).updateMany = async (filter: any, update: any) => {
    store
      .filter((doc) => doc.family === filter.family && !doc.revokedAt)
      .forEach((doc) => Object.assign(doc, update.$set));
  };
  (User as any).findById = () => ({ lean: async () => ({ _id: userId, status: userStatus }) });
});

afterEach(() => {
  RefreshToken.create = original.create;
  RefreshToken.findOne = original.findOne;
  RefreshToken.findOneAndUpdate = original.findOneAndUpdate;
  RefreshToken.updateMany = original.updateMany;
  User.findById = original.findById;
  MetaOAuthState.create = original.stateCreate;
});

const expired = { status: 401 };

test('stores only a hash of the refresh token', async () => {
  const token = await issueRefreshToken(userId);

  assert.equal(store[0].tokenHash, createHash('sha256').update(token).digest('hex'));
  assert.ok(!JSON.stringify(store).includes(token));
});

test('refresh rotates the token within the same sign-in', async () => {
  const token = await issueRefreshToken(userId);
  const session = await refreshSession(token);

  assert.notEqual(session.refreshToken, token);
  assert.ok(session.accessToken);
  assert.equal(store.length, 2);
  assert.equal(store[0].family, store[1].family);
  assert.ok(store[0].rotatedAt);
});

test('a retry straight after rotation still succeeds', async () => {
  const token = await issueRefreshToken(userId);
  await refreshSession(token);

  assert.ok((await refreshSession(token)).refreshToken);
});

test('reusing an old rotated token revokes the whole sign-in', async () => {
  const token = await issueRefreshToken(userId);
  const session = await refreshSession(token);
  store[0].rotatedAt = new Date(Date.now() - ROTATION_GRACE_MS - 1);

  await assert.rejects(refreshSession(token), expired);
  await assert.rejects(refreshSession(session.refreshToken), expired);
});

test('rejects unknown and expired tokens', async () => {
  await assert.rejects(refreshSession('unknown'), expired);

  const token = await issueRefreshToken(userId);
  store[0].expiresAt = new Date(Date.now() - 1);
  await assert.rejects(refreshSession(token), expired);
});

test('rejects and revokes the session of a suspended user', async () => {
  const token = await issueRefreshToken(userId);
  userStatus = 'suspended';

  await assert.rejects(refreshSession(token), expired);
  assert.ok(store[0].revokedAt);
});

test('sign out revokes only that sign-in', async () => {
  const phone = await issueRefreshToken(userId);
  const tablet = await issueRefreshToken(userId);
  await revokeSession(phone);

  await assert.rejects(refreshSession(phone), expired);
  assert.ok(await refreshSession(tablet));
});

test('OAuth state carries the mobile marker only when requested', async () => {
  (MetaOAuthState as any).create = async () => undefined;
  const decode = (state: string) =>
    JSON.parse(Buffer.from(state.split('.')[0], 'base64url').toString('utf8'));
  const id = userId.toHexString();

  assert.equal(decode(await createMetaOAuthState(id, id, 'mobile')).client, 'mobile');
  assert.ok(!('client' in decode(await createMetaOAuthState(id, id))));
});
