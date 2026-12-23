import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { Comment } from '../models/Comment';
import { Content } from '../models/Content';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import * as facebookService from '../services/facebook.service';
import * as instagramService from '../services/instagram.service';
import * as metaService from '../services/meta.service';
import {
  replyToComment,
  syncFacebookComments,
  syncInstagramComments,
} from '../services/comment.service';

const originalFetch = globalThis.fetch;
const originalContentFindOne = Content.findOne;
const originalPublicationFindOne = Publication.findOne;
const originalSocialAccountFindOne = SocialAccount.findOne;
const originalCommentFindOneAndUpdate = Comment.findOneAndUpdate;
const originalCommentFindOne = Comment.findOne;
const originalCommentCreate = Comment.create;
const originalToken = metaService.getSocialAccountAccessToken;
const originalFacebookReply = facebookService.replyToFacebookComment;
const originalInstagramReply = instagramService.replyToInstagramComment;

afterEach(() => {
  globalThis.fetch = originalFetch;
  Content.findOne = originalContentFindOne;
  Publication.findOne = originalPublicationFindOne;
  SocialAccount.findOne = originalSocialAccountFindOne;
  Comment.findOneAndUpdate = originalCommentFindOneAndUpdate;
  Comment.findOne = originalCommentFindOne;
  Comment.create = originalCommentCreate;
  (metaService as any).getSocialAccountAccessToken = originalToken;
  (facebookService as any).replyToFacebookComment = originalFacebookReply;
  (instagramService as any).replyToInstagramComment = originalInstagramReply;
});

test('normalizes Facebook comments and ignores malformed records', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({
    data: [
      { id: 'comment-1', message: 'Hello', from: { id: 'author-1', name: 'A' }, can_reply: true },
      { id: 'comment-2' },
      'invalid',
    ],
  }), { status: 200 })) as typeof fetch;

  const comments = await facebookService.getFacebookComments({
    platformPostId: 'post-1',
    accessToken: 'server-only-token',
  });

  assert.deepEqual(comments, [
    { id: 'comment-1', message: 'Hello', from: { id: 'author-1', name: 'A' }, can_reply: true },
  ]);
});

test('syncs only a published Facebook publication in the authenticated workspace', async () => {
  const workspaceId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  const publicationId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const writes: unknown[] = [];

  (Content as any).findOne = (query: unknown) => {
    assert.deepEqual(query, { _id: contentId, workspace: workspaceId });
    return { lean: async () => ({ _id: contentId, workspace: workspaceId }) };
  };
  (Publication as any).findOne = (query: unknown) => {
    assert.deepEqual(query, {
      content: contentId,
      workspace: workspaceId,
      platform: 'facebook',
      status: 'published',
    });
    return { lean: async () => ({
      _id: publicationId,
      content: contentId,
      workspace: workspaceId,
      socialAccount: accountId,
      platform: 'facebook',
      platformPostId: 'post-1',
      status: 'published',
    }) };
  };
  (SocialAccount as any).findOne = (query: unknown) => {
    assert.deepEqual(query, {
      _id: accountId,
      workspace: workspaceId,
      platform: 'facebook',
      status: 'connected',
    });
    return { lean: async () => ({ _id: accountId, workspace: workspaceId, platform: 'facebook' }) };
  };
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  (facebookService as any).getFacebookComments = async () => [
    { id: 'comment-1', message: 'Hello', from: { id: 'author-1', name: 'A' }, can_reply: true },
  ];
  (Comment as any).findOneAndUpdate = (query: unknown, update: unknown) => {
    writes.push({ query, update });
    const updateDocument = update as any;
    return { lean: async () => ({ ...query as object, ...updateDocument.$set, ...updateDocument.$setOnInsert }) };
  };

  const comments = await syncFacebookComments(contentId, workspaceId);

  assert.equal(comments.length, 1);
  assert.deepEqual(writes, [{
    query: {
      workspace: workspaceId,
      platform: 'facebook',
      platformCommentId: 'comment-1',
    },
    update: {
      $set: {
        content: contentId,
        publication: publicationId,
        socialAccount: accountId,
        authorPlatformId: 'author-1',
        authorName: 'A',
        message: 'Hello',
        status: 'active',
        canReply: true,
        postedAt: undefined,
      },
      $setOnInsert: {
        workspace: workspaceId,
        platform: 'facebook',
        platformCommentId: 'comment-1',
      },
    },
  }]);
});

test('normalizes Instagram comments and caps the provider request at 50', async () => {
  let requestedUrl = '';
  globalThis.fetch = (async (input: URL | RequestInfo) => {
    requestedUrl = input.toString();
    return new Response(JSON.stringify({
      data: [
        { id: 'ig-comment-1', text: 'Nice photo', from: { id: 'ig-author-1', username: 'creator' } },
        { id: 'ig-comment-2' },
      ],
    }), { status: 200 });
  }) as typeof fetch;

  const comments = await instagramService.getInstagramComments({
    platformMediaId: 'media-1',
    accessToken: 'server-only-token',
  });

  assert.match(requestedUrl, /\/media-1\/comments\?limit=50$/);
  assert.deepEqual(comments, [
    { id: 'ig-comment-1', text: 'Nice photo', from: { id: 'ig-author-1', username: 'creator' } },
  ]);
});

test('syncs Instagram comments through the published workspace publication', async () => {
  const workspaceId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  const publicationId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const writes: unknown[] = [];

  (Content as any).findOne = () => ({ lean: async () => ({ _id: contentId, workspace: workspaceId }) });
  (Publication as any).findOne = (query: unknown) => {
    assert.deepEqual(query, {
      content: contentId,
      workspace: workspaceId,
      platform: 'instagram',
      status: 'published',
    });
    return { lean: async () => ({
      _id: publicationId,
      socialAccount: accountId,
      platform: 'instagram',
      platformPostId: 'media-1',
      status: 'published',
    }) };
  };
  (SocialAccount as any).findOne = () => ({ lean: async () => ({
    _id: accountId,
    workspace: workspaceId,
    platform: 'instagram',
    status: 'connected',
  }) });
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  (instagramService as any).getInstagramComments = async () => [
    { id: 'ig-comment-1', text: 'Nice photo', from: { id: 'ig-author-1', username: 'creator' } },
  ];
  (Comment as any).findOneAndUpdate = (query: unknown, update: unknown) => {
    writes.push({ query, update });
    return { lean: async () => ({}) };
  };

  const comments = await syncInstagramComments(contentId, workspaceId);

  assert.equal(comments.length, 1);
  assert.deepEqual((writes[0] as any).query, {
    workspace: workspaceId,
    platform: 'instagram',
    platformCommentId: 'ig-comment-1',
  });
  assert.equal((writes[0] as any).update.$set.message, 'Nice photo');
  assert.equal((writes[0] as any).update.$set.authorName, 'creator');
});

test('replies to a Facebook comment and persists a child Comment', async () => {
  const workspaceId = new Types.ObjectId();
  const parentId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  const publicationId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  let createdInput: unknown;

  (Comment as any).findOne = (query: unknown) => {
    assert.deepEqual(query, { _id: parentId, workspace: workspaceId, status: 'active' });
    return { lean: async () => ({
      _id: parentId,
      content: contentId,
      publication: publicationId,
      socialAccount: accountId,
      platform: 'facebook',
      platformCommentId: 'fb-parent',
      canReply: true,
      status: 'active',
    }) };
  };
  (SocialAccount as any).findOne = () => ({ lean: async () => ({
    _id: accountId,
    workspace: workspaceId,
    platform: 'facebook',
    status: 'connected',
  }) });
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  (facebookService as any).replyToFacebookComment = async (input: unknown) => {
    assert.deepEqual(input, {
      platformCommentId: 'fb-parent',
      message: 'Thanks!',
      accessToken: 'server-only-token',
    });
    return { platformCommentId: 'fb-reply' };
  };
  (Comment as any).create = async (input: unknown) => {
    createdInput = input;
    return input;
  };

  const reply = await replyToComment({ commentId: parentId, workspaceId, message: ' Thanks! ' });

  assert.equal((reply as any).platformCommentId, 'fb-reply');
  assert.deepEqual(createdInput, {
    workspace: workspaceId,
    content: contentId,
    publication: publicationId,
    socialAccount: accountId,
    platform: 'facebook',
    platformCommentId: 'fb-reply',
    parentComment: parentId,
    message: 'Thanks!',
    status: 'active',
    canReply: false,
    repliedAt: (createdInput as any).repliedAt,
    postedAt: (createdInput as any).postedAt,
  });
});

test('rejects replies for comments that cannot be replied to', async () => {
  const workspaceId = new Types.ObjectId();
  const parentId = new Types.ObjectId();
  (Comment as any).findOne = () => ({ lean: async () => ({
    _id: parentId,
    platform: 'instagram',
    canReply: false,
    status: 'active',
  }) });

  await assert.rejects(
    replyToComment({ commentId: parentId, workspaceId, message: 'Nope' }),
    (error: { status?: number }) => error.status === 409
  );
});

test('replies to an Instagram comment through the replies edge', async () => {
  let requestedUrl = '';
  let requestedInit: RequestInit | undefined;
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    requestedUrl = input.toString();
    requestedInit = init;
    return new Response(JSON.stringify({ id: 'ig-reply' }), { status: 200 });
  }) as typeof fetch;

  const result = await instagramService.replyToInstagramComment({
    platformCommentId: 'ig-parent',
    message: 'Thanks!',
    accessToken: 'server-only-token',
  });

  assert.match(requestedUrl, /\/ig-parent\/replies$/);
  assert.equal(requestedInit?.method, 'POST');
  assert.equal(await (requestedInit?.body as URLSearchParams).get('message'), 'Thanks!');
  assert.deepEqual(result, { platformCommentId: 'ig-reply' });
});