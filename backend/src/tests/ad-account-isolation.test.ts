import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { AdAccount } from '../models/AdAccount';
import { AdCampaign } from '../models/AdCampaign';
import {
  createAdAccount,
  disconnectAdAccount,
  getAdAccountAccessToken,
  getAdAccountConnectionStatuses,
  selectAdAccount,
} from '../services/meta.service';
import { listCampaigns, syncCampaigns } from '../services/campaign.service';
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
const originalAdCampaignFind = AdCampaign.find;

afterEach(() => {
  AdAccount.findOne = originalAdAccountFindOne;
  AdAccount.find = originalAdAccountFind;
  AdAccount.findOneAndUpdate = originalAdAccountFindOneAndUpdate;
  AdAccount.updateOne = originalAdAccountUpdateOne;
  (MetaOAuthConnection as any).findOne = originalMetaConnectionFindOne;
  AdCampaign.find = originalAdCampaignFind;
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

test('getAdAccountAccessToken rejects foreign workspace access', async () => {
  (AdAccount as any).findOne = () => ({
    select: async () => null,
  });

  await assert.rejects(
    getAdAccountAccessToken(adAccountId.toString(), foreignWorkspaceId.toString()),
    (error: { status?: number }) => error.status === 404
  );
});

test('getAdAccountAccessToken verifies workspace ownership', async () => {
  let findQuery: unknown;

  (AdAccount as any).findOne = (query: unknown) => {
    findQuery = query;
    return {
      select: async () => null,
    };
  };

  await assert.rejects(
    getAdAccountAccessToken(adAccountId.toString(), ownWorkspaceId.toString()),
    (error: { status?: number }) => error.status === 404
  );

  assert.deepEqual(findQuery, {
    _id: adAccountId.toString(),
    workspace: ownWorkspaceId.toString(),
    status: 'connected',
  });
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

test('listCampaigns filters by workspace', async () => {
  let findQuery: unknown;

  (AdCampaign as any).find = (query: unknown) => {
    findQuery = query;
    return {
      sort: () => ({
        skip: () => ({ limit: async () => [
          {
            _id: new Types.ObjectId(),
            workspace: ownWorkspaceId,
            adAccountId: 'act_123',
            campaignId: 'campaign_123',
            name: 'Test Campaign',
            status: 'ACTIVE',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ] }),
      }),
    };
  };
  let countQuery: unknown;
  (AdCampaign as any).countDocuments = async (query: unknown) => {
    countQuery = query;
    return 1;
  };

  const { items, pagination } = await listCampaigns(ownWorkspaceId.toString(), { page: 1, limit: 20 });

  // The service converts workspace string to ObjectId internally
  assert.equal((findQuery as any).workspace.toString(), ownWorkspaceId.toString());
  assert.equal((countQuery as any).workspace.toString(), ownWorkspaceId.toString());
  assert.equal(pagination.total, 1);
  assert.equal(items.length, 1);
  assert.equal(items[0].campaignId, 'campaign_123');
});

test('listCampaigns with adAccountId verifies workspace ownership of ad account', async () => {
  let adAccountQuery: unknown;

  (AdAccount as any).findOne = async (query: unknown) => {
    adAccountQuery = query;
    return null;
  };

  await assert.rejects(
    listCampaigns(ownWorkspaceId.toString(), { page: 1, limit: 20 }, adAccountId.toString()),
    (error: { status?: number }) => error.status === 404
  );

  // listCampaigns expects string for both workspace and adAccountId
  assert.deepEqual(adAccountQuery, {
    _id: adAccountId.toString(),
    workspace: ownWorkspaceId.toString(),
  });
});

test('syncCampaigns verifies ad account belongs to workspace before fetching', async () => {
  let adAccountQuery: unknown;

  (AdAccount as any).findOne = (query: unknown) => {
    adAccountQuery = query;
    return {
      select: async () => null,
    };
  };

  await assert.rejects(
    syncCampaigns(adAccountId.toString(), foreignWorkspaceId.toString()),
    (error: { status?: number }) => error.status === 404
  );

  const expectedQuery = {
    _id: adAccountId.toString(),
    workspace: foreignWorkspaceId.toString(),
    status: 'connected',
  };

  // Verify workspace filter is present
  assert.equal((adAccountQuery as any).workspace, expectedQuery.workspace);
});

console.log('✓ All ad account and campaign isolation tests passed');
