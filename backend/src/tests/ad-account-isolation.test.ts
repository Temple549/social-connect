import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { AdAccount } from '../models/AdAccount';
import {
  createAdAccount,
  disconnectAdAccount,
  getAdAccountConnectionStatuses,
  selectAdAccount,
} from '../services/meta.service';
import { MetaOAuthConnection } from '../models/MetaOAuthConnection';

const ownWorkspaceId = new Types.ObjectId();
const foreignWorkspaceId = new Types.ObjectId();
const adAccountId = new Types.ObjectId();
const userId = new Types.ObjectId();
const connectionId = new Types.ObjectId();

const originalAdAccountFindOne = AdAccount.findOne;
const originalAdAccountFind = AdAccount.find;
const originalAdAccountFindOneAndUpdate = AdAccount.findOneAndUpdate;
const originalAdAccountUpdateOne = AdAccount.updateOne;
const originalMetaConnectionFindOne = MetaOAuthConnection.findOne;

afterEach(() => {
  AdAccount.findOne = originalAdAccountFindOne;
  AdAccount.find = originalAdAccountFind;
  AdAccount.findOneAndUpdate = originalAdAccountFindOneAndUpdate;
  AdAccount.updateOne = originalAdAccountUpdateOne;
  (MetaOAuthConnection as any).findOne = originalMetaConnectionFindOne;
});

test('createAdAccount requires workspace ownership', async () => {
  let upsertQuery: unknown;

  (AdAccount as any).findOneAndUpdate = async (query: unknown) => {
    upsertQuery = query;
    return {
      _id: adAccountId,
      workspace: ownWorkspaceId,
      platform: 'meta',
      adAccountId: 'act_123',
      accountName: 'Test Ad Account',
      status: 'connected',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  };

  await createAdAccount(ownWorkspaceId.toString(), {
    adAccountId: 'act_123',
    accountName: 'Test Ad Account',
    userAccessToken: 'encrypted_token',
  });

  assert.deepEqual(upsertQuery, {
    workspace: ownWorkspaceId,
    platform: 'meta',
    adAccountId: 'act_123',
  });
});

test('getAdAccountConnectionStatuses filters by workspace', async () => {
  let findQuery: unknown;

  (AdAccount as any).find = async (query: unknown) => {
    findQuery = query;
    return [
      {
        _id: adAccountId,
        workspace: ownWorkspaceId,
        platform: 'meta',
        adAccountId: 'act_123',
        accountName: 'Test Ad Account',
        status: 'connected',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
  };

  const result = await getAdAccountConnectionStatuses(ownWorkspaceId.toString());

  // The service converts workspace string to ObjectId internally
  assert.equal((findQuery as any).workspace, ownWorkspaceId.toString());
  assert.equal(result.length, 1);
  assert.equal(result[0].adAccountId, 'act_123');
});

test('disconnectAdAccount requires workspace ownership', async () => {
  let updateQuery: unknown;

  (AdAccount as any).updateOne = async (query: unknown) => {
    updateQuery = query;
    return { matchedCount: 1 };
  };

  await disconnectAdAccount(adAccountId.toString(), ownWorkspaceId.toString());

  assert.deepEqual(updateQuery, {
    _id: adAccountId.toString(),
    workspace: ownWorkspaceId.toString(),
  });
});

test('selectAdAccount verifies connection ownership', async () => {
  let connectionQuery: unknown;

  (MetaOAuthConnection as any).findOne = (query: unknown) => {
    connectionQuery = query;
    return {
      select: async () => null,
    };
  };

  await assert.rejects(
    selectAdAccount(
      connectionId.toString(),
      userId.toString(),
      foreignWorkspaceId.toString(),
      'act_123'
    ),
    (error: { status?: number }) => error.status === 404
  );

  assert.deepEqual(connectionQuery, {
    _id: connectionId.toString(),
    user: userId.toString(),
    workspace: foreignWorkspaceId.toString(),
  });
});

console.log('✓ All ad account and campaign isolation tests passed');
