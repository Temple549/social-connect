import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { SocialAccount } from '../models/SocialAccount';
import * as metaService from '../services/meta.service';
import { publishFacebookContent } from '../services/facebook.service';

const workspaceId = new Types.ObjectId();
const contentId = new Types.ObjectId();
const accountId = new Types.ObjectId();
const originalContentFindOne = Content.findOne;
const originalSocialAccountFindOne = SocialAccount.findOne;
const originalMediaFind = Media.find;
const originalGetToken = metaService.getSocialAccountAccessToken;
const originalFetch = globalThis.fetch;

afterEach(() => {
  Content.findOne = originalContentFindOne;
  SocialAccount.findOne = originalSocialAccountFindOne;
  Media.find = originalMediaFind;
  (metaService as any).getSocialAccountAccessToken = originalGetToken;
  globalThis.fetch = originalFetch;
});

function mockLeanFindOne<T>(value: T) {
  return { lean: async () => value } as any;
}

function mockMediaFind<T>(value: T) {
  return { sort: () => ({ lean: async () => value }) } as any;
}

function mockAccount() {
  return {
    _id: accountId,
    workspace: workspaceId,
    platform: 'facebook',
    pageId: 'page-1',
    status: 'connected',
  };
}

function mockResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    text: async () => JSON.stringify(body),
  } as Response;
}

test('publishes caption-only content to the tenant-owned Page feed', async () => {
  let requestedUrl = '';
  let requestedInit: RequestInit | undefined;
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId, caption: 'Hello Page' });
  (SocialAccount as any).findOne = () => mockLeanFindOne(mockAccount());
  (Media as any).find = () => mockMediaFind([]);
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  globalThis.fetch = async (url, init) => {
    requestedUrl = String(url);
    requestedInit = init;
    return mockResponse({ id: 'post-1' });
  };

  const result = await publishFacebookContent({ workspaceId, contentId, socialAccountId: accountId });
  const body = new URLSearchParams(requestedInit?.body as URLSearchParams);

  assert.equal(result.platformPostId, 'post-1');
  assert.match(requestedUrl, /\/page-1\/feed\?appsecret_proof=[0-9a-f]{64}$/);
  assert.equal(body.get('message'), 'Hello Page');
  assert.equal(body.get('access_token'), 'server-only-token');
  assert.equal(JSON.stringify(result).includes('server-only-token'), false);
});

test('publishes one image through the Page photos endpoint', async () => {
  let requestedUrl = '';
  let requestedBody: URLSearchParams | undefined;
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId, caption: 'Photo caption' });
  (SocialAccount as any).findOne = () => mockLeanFindOne(mockAccount());
  (Media as any).find = () => mockMediaFind([{
    type: 'image',
    mimeType: 'image/jpeg',
    url: 'https://cdn.example/photo.jpg',
  }]);
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  globalThis.fetch = async (url, init) => {
    requestedUrl = String(url);
    requestedBody = init?.body as URLSearchParams;
    return mockResponse({ post_id: 'photo-post-1' });
  };

  const result = await publishFacebookContent({ workspaceId, contentId, socialAccountId: accountId });

  assert.match(requestedUrl, /\/page-1\/photos\?appsecret_proof=[0-9a-f]{64}$/);
  assert.equal(requestedBody?.get('url'), 'https://cdn.example/photo.jpg');
  assert.equal(requestedBody?.get('caption'), 'Photo caption');
  assert.equal(result.platformPostId, 'photo-post-1');
});

test('rejects video and multiple media without calling Facebook', async () => {
  let fetchCalled = false;
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId, caption: 'Video' });
  (SocialAccount as any).findOne = () => mockLeanFindOne(mockAccount());
  (Media as any).find = () => mockMediaFind([{ type: 'video' }]);
  globalThis.fetch = async () => {
    fetchCalled = true;
    return mockResponse({ id: 'unexpected' });
  };

  await assert.rejects(
    publishFacebookContent({ workspaceId, contentId, socialAccountId: accountId }),
    (error: { status?: number }) => error.status === 400
  );
  assert.equal(fetchCalled, false);

  (Media as any).find = () => mockMediaFind([{ type: 'image' }, { type: 'image' }]);
  await assert.rejects(
    publishFacebookContent({ workspaceId, contentId, socialAccountId: accountId }),
    (error: { status?: number }) => error.status === 400
  );
});

test('rejects content or account from another workspace', async () => {
  (Content as any).findOne = () => mockLeanFindOne(null);
  (SocialAccount as any).findOne = () => mockLeanFindOne(null);
  (Media as any).find = () => mockMediaFind([]);

  await assert.rejects(
    publishFacebookContent({ workspaceId, contentId, socialAccountId: accountId }),
    (error: { status?: number }) => error.status === 404
  );
});
