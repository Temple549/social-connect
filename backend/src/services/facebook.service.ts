import env from '../config/env';
import { SocialAccount } from '../models/SocialAccount';
import { graphRequest } from './publishing/graph-request';
import {
  accessTokenFor,
  findSubmittedPost,
  loadPost,
  noHooks,
  PublishHooks,
  PublishInput,
  readPosts,
  ReconcileInput,
  ReconcileResult,
} from './publishing/provider';
import { PublishError, unclearOutcome } from './publishing/publish-error';

const FACEBOOK_GRAPH_HOST = 'https://graph.facebook.com';

export interface FacebookPublishResult {
  platformPostId: string;
}

export interface FacebookCommentResult {
  id: string;
  message: string;
  from?: { id?: string; name?: string };
  created_time?: string;
  can_reply?: boolean;
}

function providerError(message: string, status = 502): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

export async function publishFacebookContent(
  input: PublishInput,
  hooks: PublishHooks = noHooks
): Promise<FacebookPublishResult> {
  const { text, media, account } = await loadPost(input, 'facebook');

  if (media.length > 1) {
    throw new PublishError('rejected', 'UNSUPPORTED_MEDIA', 'Facebook posts can have at most one image.');
  }
  if (media[0]?.type === 'video') {
    throw new PublishError('rejected', 'UNSUPPORTED_MEDIA', 'Publishing video to Facebook is not supported yet.');
  }
  if (!text && !media[0]) {
    throw new PublishError('rejected', 'EMPTY_POST', 'Add a caption or an image before publishing.');
  }

  const accessToken = await accessTokenFor(input.socialAccountId, input.workspaceId);
  await hooks.beforeSubmit(text);
  const result = await graphRequest({
    stage: 'submit',
    method: 'POST',
    path: `/${account.pageId}/${media[0] ? 'photos' : 'feed'}`,
    accessToken,
    fields: media[0]
      ? { url: media[0].url, caption: text, access_token: accessToken }
      : { message: text, access_token: accessToken },
  });

  // For photos, "id" is the photo and "post_id" is the post that shows it.
  const platformPostId = result.post_id ?? result.id;
  if (typeof platformPostId !== 'string' || !platformPostId) {
    throw unclearOutcome();
  }
  return { platformPostId };
}

/**
 * Look for a post on the Page. Facebook offers no way to ask whether one particular
 * request succeeded, so finding the post is proof and not finding it is not.
 */
export async function reconcileFacebookPublication(input: ReconcileInput): Promise<ReconcileResult> {
  const account = await SocialAccount.findOne({
    _id: input.socialAccountId,
    workspace: input.workspaceId,
    platform: 'facebook',
  }).lean();
  if (!account) return { outcome: 'unknown' };

  const accessToken = await accessTokenFor(input.socialAccountId, input.workspaceId);
  const feed = await graphRequest({
    stage: 'prepare',
    method: 'GET',
    path: `/${account.pageId}/feed?fields=id,message,created_time&limit=100`,
    accessToken,
  });
  const platformPostId = await findSubmittedPost('facebook', readPosts(feed, 'message', 'created_time'), input);
  return platformPostId ? { outcome: 'published', platformPostId } : { outcome: 'unknown' };
}

export async function getFacebookComments(input: {
  platformPostId: string;
  accessToken: string;
  limit?: number;
}): Promise<FacebookCommentResult[]> {
  const limit = input.limit ?? 100;
  const url = new URL(`${FACEBOOK_GRAPH_HOST}/${env.META_API_VERSION}/${input.platformPostId}/comments`);
  url.search = new URLSearchParams({
    fields: 'id,message,from,created_time,can_reply',
    filter: 'toplevel',
    limit: String(limit),
  }).toString();

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${input.accessToken}` },
  });
  const body = await response.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw providerError('Facebook returned an invalid comments response.');
  }

  if (!response.ok) {
    throw providerError(
      'Facebook comment retrieval failed.',
      response.status >= 400 && response.status < 500 ? 400 : 502
    );
  }

  if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { data?: unknown }).data)) {
    throw providerError('Facebook returned an invalid comments response.');
  }

  return (parsed as { data: unknown[] }).data.filter((comment): comment is FacebookCommentResult => {
    if (typeof comment !== 'object' || comment === null) {
      return false;
    }

    const candidate = comment as { id?: unknown; message?: unknown };
    return typeof candidate.id === 'string' && typeof candidate.message === 'string';
  });
}

export async function replyToFacebookComment(input: {
  platformCommentId: string;
  message: string;
  accessToken: string;
}): Promise<{ platformCommentId: string }> {
  const response = await fetch(
    `${FACEBOOK_GRAPH_HOST}/${env.META_API_VERSION}/${input.platformCommentId}/comments`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ message: input.message }),
    }
  );
  const body = await response.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw providerError('Facebook returned an invalid reply response.');
  }

  if (!response.ok || typeof parsed !== 'object' || parsed === null || typeof (parsed as { id?: unknown }).id !== 'string') {
    throw providerError(
      'Facebook comment reply failed.',
      response.status >= 400 && response.status < 500 ? 400 : 502
    );
  }

  return { platformCommentId: (parsed as { id: string }).id };
}