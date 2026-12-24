import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { getMediaController } from '../controllers/media.controller';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import * as mediaService from '../services/media.service';
import { getMediaByContent } from '../services/media.service';

const contentId = new Types.ObjectId();
const mediaId = new Types.ObjectId();
const ownWorkspaceId = new Types.ObjectId();
const foreignWorkspaceId = new Types.ObjectId();

const mediaDocument = {
  _id: mediaId,
  content: contentId,
  workspace: ownWorkspaceId,
  uploadedBy: new Types.ObjectId(),
  type: 'image' as const,
  url: 'https://example.com/media.jpg',
  publicId: 'social-connect/media/test',
  fileName: 'test.jpg',
  mimeType: 'image/jpeg',
  size: 128,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const originalContentFindOne = Content.findOne;
const originalMediaFind = Media.find;
const originalGetMediaByContent = mediaService.getMediaByContent;

afterEach(() => {
  Content.findOne = originalContentFindOne;
  Media.find = originalMediaFind;
  (mediaService as any).getMediaByContent = originalGetMediaByContent;
});

test('lists only media for content in the authenticated workspace', async () => {
  let contentQuery: unknown;
  let mediaQuery: unknown;

  (Content as any).findOne = async (query: unknown) => {
    contentQuery = query;
    return { _id: contentId, workspace: ownWorkspaceId };
  };
  (Media as any).find = (query: unknown) => {
    mediaQuery = query;
    return { sort: async () => [mediaDocument] };
  };

  const result = await getMediaByContent(contentId, ownWorkspaceId);

  assert.deepEqual(contentQuery, { _id: contentId, workspace: ownWorkspaceId });
  assert.deepEqual(mediaQuery, { content: contentId, workspace: ownWorkspaceId });
  assert.equal(result[0]?.id, mediaId);
});

test('rejects a content resource from another workspace before listing media', async () => {
  let mediaQueryCalled = false;

  (Content as any).findOne = async () => null;
  (Media as any).find = () => {
    mediaQueryCalled = true;
    return { sort: async () => [] };
  };

  await assert.rejects(
    getMediaByContent(contentId, foreignWorkspaceId),
    (error: { status?: number }) => error.status === 404
  );
  assert.equal(mediaQueryCalled, false);
});

test('ignores a client-supplied workspace override', async () => {
  let serviceWorkspaceId: Types.ObjectId | undefined;
  let responseStatus: number | undefined;

  (mediaService as any).getMediaByContent = async (
    _requestedContentId: Types.ObjectId,
    requestedWorkspaceId: Types.ObjectId
  ) => {
    serviceWorkspaceId = requestedWorkspaceId;
    return [];
  };

  const request = {
    params: { id: contentId.toHexString() },
    workspaceId: ownWorkspaceId.toHexString(),
    body: { workspaceId: foreignWorkspaceId.toHexString() },
  };
  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: () => undefined };
    },
  };

  await getMediaController(request as any, response as any, () => undefined);

  assert.equal(serviceWorkspaceId?.toHexString(), ownWorkspaceId.toHexString());
  assert.equal(responseStatus, 200);
});