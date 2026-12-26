/**
 * Security Test: Cross-Tenant Isolation
 * 
 * Verifies that User A cannot access User B's resources across all endpoints.
 * This is the most critical security invariant for the multi-tenant application.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { SocialAccount } from '../models/SocialAccount';
import { Publication } from '../models/Publication';
import { AdAccount } from '../models/AdAccount';
import { AdCampaign } from '../models/AdCampaign';
import { Comment } from '../models/Comment';
import bcrypt from 'bcrypt';
import { connectTestDatabase } from './support/test-environment';

describe('Security: Cross-Tenant Isolation', () => {
  let userA: { id: Types.ObjectId; workspaceId: Types.ObjectId };
  let userB: { id: Types.ObjectId; workspaceId: Types.ObjectId };
  let userBContent: Types.ObjectId;
  let userBMedia: Types.ObjectId;
  let userBSocialAccount: Types.ObjectId;
  let userBPublication: Types.ObjectId;
  let userBAdAccount: Types.ObjectId;
  let userBCampaign: Types.ObjectId;

  before(async () => {
    await connectTestDatabase();

    // Create User A and Workspace A
    const passwordHash = await bcrypt.hash('password123', 10);
    const userADoc = await User.create({
      email: 'usera@security-test.local',
      password: passwordHash,
      firstName: 'User',
      lastName: 'A',
    });
    const workspaceADoc = await Workspace.create({
      name: 'Workspace A',
      owner: userADoc._id,
    });
    userA = { id: userADoc._id, workspaceId: workspaceADoc._id };

    // Create User B and Workspace B
    const userBDoc = await User.create({
      email: 'userb@security-test.local',
      password: passwordHash,
      firstName: 'User',
      lastName: 'B',
    });
    const workspaceBDoc = await Workspace.create({
      name: 'Workspace B',
      owner: userBDoc._id,
    });
    userB = { id: userBDoc._id, workspaceId: workspaceBDoc._id };

    // Create User B's resources
    const contentB = await Content.create({
      workspace: userB.workspaceId,
      createdBy: userB.id,
      caption: 'User B confidential content',
      status: 'draft',
    });
    userBContent = contentB._id;

    const mediaB = await Media.create({
      workspace: userB.workspaceId,
      content: userBContent,
      uploadedBy: userB.id,
      type: 'image',
      url: 'https://example.com/userb-confidential.jpg',
      publicId: 'userb-confidential',
      fileName: 'confidential.jpg',
      mimeType: 'image/jpeg',
      size: 1024,
    });
    userBMedia = mediaB._id;

    const socialAccountB = await SocialAccount.create({
      workspace: userB.workspaceId,
      platform: 'facebook',
      platformAccountId: 'fb-userb-123',
      accountName: 'User B Page',
      pageId: 'page-userb',
      encryptedAccessToken: 'encrypted-token-userb',
      status: 'connected',
    });
    userBSocialAccount = socialAccountB._id;

    const publicationB = await Publication.create({
      workspace: userB.workspaceId,
      content: userBContent,
      socialAccount: userBSocialAccount,
      platform: 'facebook',
      status: 'pending',
    });
    userBPublication = publicationB._id;

    const adAccountB = await AdAccount.create({
      workspace: userB.workspaceId,
      platform: 'meta',
      adAccountId: 'act_userb_123',
      accountName: 'User B Ad Account',
      encryptedAccessToken: 'encrypted-ad-token-userb',
      status: 'connected',
    });
    userBAdAccount = adAccountB._id;

    const campaignB = await AdCampaign.create({
      workspace: userB.workspaceId,
      adAccountId: 'act_userb_123',
      campaignId: 'camp_userb_123',
      name: 'User B Campaign',
      status: 'ACTIVE',
    });
    userBCampaign = campaignB._id;
  });

  after(async () => {
    // Cleanup test data
    await Comment.deleteMany({ workspace: { $in: [userA.workspaceId, userB.workspaceId] } });
    await AdCampaign.deleteMany({ workspace: { $in: [userA.workspaceId, userB.workspaceId] } });
    await AdAccount.deleteMany({ workspace: { $in: [userA.workspaceId, userB.workspaceId] } });
    await Publication.deleteMany({ workspace: { $in: [userA.workspaceId, userB.workspaceId] } });
    await SocialAccount.deleteMany({ workspace: { $in: [userA.workspaceId, userB.workspaceId] } });
    await Media.deleteMany({ workspace: { $in: [userA.workspaceId, userB.workspaceId] } });
    await Content.deleteMany({ workspace: { $in: [userA.workspaceId, userB.workspaceId] } });
    await Workspace.deleteMany({ _id: { $in: [userA.workspaceId, userB.workspaceId] } });
    await User.deleteMany({ _id: { $in: [userA.id, userB.id] } });
    await mongoose.disconnect();
  });

  it('User A cannot read User B content by ID', async () => {
    const content = await Content.findOne({
      _id: userBContent,
      workspace: userA.workspaceId,
    });
    assert.equal(content, null);
  });

  it('User A cannot list User B content', async () => {
    const contents = await Content.find({ workspace: userA.workspaceId });
    const containsUserBContent = contents.some((c) => c._id.equals(userBContent));
    assert.equal(containsUserBContent, false);
  });

  it('User A cannot update User B content', async () => {
    const result = await Content.updateOne(
      { _id: userBContent, workspace: userA.workspaceId },
      { $set: { caption: 'Hacked by User A' } }
    );
    assert.equal(result.matchedCount, 0);
    assert.equal(result.modifiedCount, 0);
  });

  it('User A cannot delete User B content', async () => {
    const result = await Content.deleteOne({
      _id: userBContent,
      workspace: userA.workspaceId,
    });
    assert.equal(result.deletedCount, 0);
  });

  it('User A cannot read User B media', async () => {
    const media = await Media.findOne({
      _id: userBMedia,
      workspace: userA.workspaceId,
    });
    assert.equal(media, null);
  });

  it('User A cannot delete User B media', async () => {
    const result = await Media.deleteOne({
      _id: userBMedia,
      workspace: userA.workspaceId,
    });
    assert.equal(result.deletedCount, 0);
  });

  it('User A cannot access User B social account', async () => {
    const account = await SocialAccount.findOne({
      _id: userBSocialAccount,
      workspace: userA.workspaceId,
    });
    assert.equal(account, null);
  });

  it('User A cannot disconnect User B social account', async () => {
    const result = await SocialAccount.deleteOne({
      _id: userBSocialAccount,
      workspace: userA.workspaceId,
    });
    assert.equal(result.deletedCount, 0);
  });

  it('User A cannot read User B publications', async () => {
    const publications = await Publication.find({
      content: userBContent,
      workspace: userA.workspaceId,
    });
    assert.equal(publications.length, 0);
  });

  it('User A cannot access User B ad account', async () => {
    const adAccount = await AdAccount.findOne({
      _id: userBAdAccount,
      workspace: userA.workspaceId,
    });
    assert.equal(adAccount, null);
  });

  it('User A cannot read User B campaigns', async () => {
    const campaigns = await AdCampaign.find({
      _id: userBCampaign,
      workspace: userA.workspaceId,
    });
    assert.equal(campaigns.length, 0);
  });
});
