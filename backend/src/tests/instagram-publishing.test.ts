import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { SocialAccount } from '../models/SocialAccount';
import * as metaService from '../services/meta.service';
import { publishingConfig } from '../config/publishing';
import { publishInstagramContent } from '../services/instagram.service';

const workspaceId = new Types.ObjectId();
const contentId = new Types.ObjectId();
const accountId = new Types.ObjectId();
const originalContentFindOne = Content.findOne;
const originalSocialAccountFindOne = SocialAccount.findOne;
const originalMediaFind = Media.find;
const originalGetToken = metaService.getSocialAccountAccessToken;
const originalFetch = globalThis.fetch;
publishingConfig.containerPollMs = 1;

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
    platform: 'instagram',
    platformAccountId: 'ig-1',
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

test('creates, polls, and publishes one JPEG Instagram container', async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId, caption: 'Hello Instagram' });
  (SocialAccount as any).findOne = () => mockLeanFindOne(mockAccount());
  (Media as any).find = () => mockMediaFind([{
    type: 'image',
    mimeType: 'image/jpeg',
    url: 'https://cdn.example/photo.jpg',
  }]);
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    if (requests.length === 1) return mockResponse({ id: 'container-1' });
    if (requests.length === 2) return mockResponse({ status_code: 'FINISHED' });
    return mockResponse({ id: 'ig-media-1' });
  };

  const result = await publishInstagramContent({ workspaceId, contentId, socialAccountId: accountId });
  const createBody = new URLSearchParams(requests[0].init?.body as URLSearchParams);
  const publishBody = new URLSearchParams(requests[2].init?.body as URLSearchParams);

  assert.equal(result.platformPostId, 'ig-media-1');
  assert.match(requests[0].url, /\/ig-1\/media\?appsecret_proof=[0-9a-f]{64}$/);
  assert.equal(createBody.get('image_url'), 'https://cdn.example/photo.jpg');
  assert.equal(createBody.get('caption'), 'Hello Instagram');
  assert.match(requests[1].url, /\/container-1\?fields=status_code&appsecret_proof=[0-9a-f]{64}$/);
  assert.match(requests[2].url, /\/ig-1\/media_publish\?appsecret_proof=[0-9a-f]{64}$/);
  assert.equal(publishBody.get('creation_id'), 'container-1');
  assert.equal(requests.some((request) => request.url.includes('server-only-token')), false);
  assert.equal(requests.some((request) => String(request.init?.body).includes('server-only-token')), false);
});

test('rejects non-JPEG, missing, or multiple Instagram media before provider calls', async () => {
  let fetchCalled = false;
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId });
  (SocialAccount as any).findOne = () => mockLeanFindOne(mockAccount());
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  globalThis.fetch = async () => {
    fetchCalled = true;
    return mockResponse({ id: 'unexpected' });
  };

  for (const media of [
    [],
    [{ type: 'image', mimeType: 'image/png' }],
    [{ type: 'image', mimeType: 'image/jpeg' }, { type: 'image', mimeType: 'image/jpeg' }],
  ]) {
    (Media as any).find = () => mockMediaFind(media);
    await assert.rejects(
      publishInstagramContent({ workspaceId, contentId, socialAccountId: accountId }),
      (error: { status?: number }) => error.status === 400
    );
  }
  assert.equal(fetchCalled, false);
});

test('does not publish while the Instagram container has no usable status', async () => {
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId });
  (SocialAccount as any).findOne = () => mockLeanFindOne(mockAccount());
  (Media as any).find = () => mockMediaFind([{
    type: 'image',
    mimeType: 'image/jpeg',
    url: 'https://cdn.example/photo.jpg',
  }]);
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  globalThis.fetch = async (_url, _init) => mockResponse({ id: 'container-1' });

  await assert.rejects(
    publishInstagramContent({ workspaceId, contentId, socialAccountId: accountId }),
    (error: { kind?: string }) => error.kind === 'retry'
  );
});
