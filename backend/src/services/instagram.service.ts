import env from '../config/env';
import { publishingConfig } from '../config/publishing';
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
/** Meta asks for few checks. If the image is not ready by then, a later attempt continues. */
const CONTAINER_CHECKS = 2;

export interface InstagramPublishResult {
  platformPostId: string;
}

export interface InstagramCommentResult {
  id: string;
  text: string;
  from?: { id?: string; username?: string };
  timestamp?: string;
}

function providerError(message: string, status = 502): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function containerStatus(containerId: string, accessToken: string): Promise<string> {
  const body = await graphRequest({
    stage: 'prepare',
    method: 'GET',
    path: `/${containerId}?fields=status_code`,
    accessToken,
  });
  return typeof body.status_code === 'string' ? body.status_code : '';
}

export async function getInstagramComments(input: {
  platformMediaId: string;
  accessToken: string;
}): Promise<InstagramCommentResult[]> {
  const response = await fetch(
    `${FACEBOOK_GRAPH_HOST}/${env.META_API_VERSION}/${input.platformMediaId}/comments?limit=50`,
    { headers: { Authorization: `Bearer ${input.accessToken}` } }
  );
  const body = await response.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw providerError('Instagram returned an invalid comments response.');
  }

  if (!response.ok) {
    throw providerError(
      'Instagram comment retrieval failed.',
      response.status >= 400 && response.status < 500 ? 400 : 502
    );
  }

  if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { data?: unknown }).data)) {
    throw providerError('Instagram returned an invalid comments response.');
  }

  return (parsed as { data: unknown[] }).data.filter((comment): comment is InstagramCommentResult => {
    if (typeof comment !== 'object' || comment === null) {
      return false;
    }

    const candidate = comment as { id?: unknown; text?: unknown };
    return typeof candidate.id === 'string' && typeof candidate.text === 'string';
  });
}

export async function replyToInstagramComment(input: {
  platformCommentId: string;
  message: string;
  accessToken: string;
}): Promise<{ platformCommentId: string }> {
  const response = await fetch(
    `${FACEBOOK_GRAPH_HOST}/${env.META_API_VERSION}/${input.platformCommentId}/replies`,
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
    throw providerError('Instagram returned an invalid reply response.');
  }

  if (!response.ok || typeof parsed !== 'object' || parsed === null || typeof (parsed as { id?: unknown }).id !== 'string') {
    throw providerError(
      'Instagram comment reply failed.',
      response.status >= 400 && response.status < 500 ? 400 : 502
    );
  }

  return { platformCommentId: (parsed as { id: string }).id };
}

export async function publishInstagramContent(
  input: PublishInput,
  hooks: PublishHooks = noHooks
): Promise<InstagramPublishResult> {
  const { text, media, account } = await loadPost(input, 'instagram');
  if (media.length !== 1 || media[0].type !== 'image' || media[0].mimeType !== 'image/jpeg') {
    throw new PublishError('rejected', 'UNSUPPORTED_MEDIA', 'Instagram posts need exactly one JPEG image.');
  }

  const accessToken = await accessTokenFor(input.socialAccountId, input.workspaceId);
  const accountPath = `/${account.platformAccountId}`;

  // Continue with the container of an earlier attempt, unless it can no longer be used.
  let containerId = hooks.containerId;
  let status = containerId ? await containerStatus(containerId, accessToken) : '';
  if (status === 'PUBLISHED') {
    // Only possible if an earlier attempt did succeed. Let the outcome check settle it.
    await hooks.beforeSubmit(text);
    throw unclearOutcome();
  }
  if (!containerId || status === 'ERROR' || status === 'EXPIRED') {
    const container = await graphRequest({
      stage: 'prepare',
      method: 'POST',
      path: `${accountPath}/media`,
      accessToken,
      fields: { image_url: media[0].url, caption: text },
    });
    if (typeof container.id !== 'string' || !container.id) {
      throw new PublishError('retry', 'META_UNAVAILABLE', 'Instagram returned an unreadable response.');
    }
    containerId = container.id;
    await hooks.saveContainer(containerId);
    status = await containerStatus(containerId, accessToken);
  }

  for (let check = 1; status !== 'FINISHED' && check < CONTAINER_CHECKS; check += 1) {
    if (status === 'ERROR' || status === 'EXPIRED') break;
    await pause(publishingConfig.containerPollMs);
    status = await containerStatus(containerId, accessToken);
  }
  if (status === 'ERROR' || status === 'EXPIRED') {
    await hooks.saveContainer(null);
    throw new PublishError('rejected', 'MEDIA_REJECTED', 'Instagram could not process the image. Try another image.');
  }
  if (status !== 'FINISHED') {
    throw new PublishError('retry', 'MEDIA_PROCESSING', 'Instagram is still processing the image.');
  }

  await hooks.beforeSubmit(text);
  const published = await graphRequest({
    stage: 'submit',
    method: 'POST',
    path: `${accountPath}/media_publish`,
    accessToken,
    fields: { creation_id: containerId },
  });
  if (typeof published.id !== 'string' || !published.id) {
    throw unclearOutcome();
  }
  return { platformPostId: published.id };
}

/** Ask Instagram what became of the container. Unlike Facebook, it gives a clear answer. */
export async function reconcileInstagramPublication(input: ReconcileInput): Promise<ReconcileResult> {
  const account = await SocialAccount.findOne({
    _id: input.socialAccountId,
    workspace: input.workspaceId,
    platform: 'instagram',
  }).lean();
  if (!account || !input.containerId) return { outcome: 'unknown' };

  const accessToken = await accessTokenFor(input.socialAccountId, input.workspaceId);
  switch (await containerStatus(input.containerId, accessToken)) {
    case 'PUBLISHED': {
      // The container does not name the post it became, so find it among recent posts.
      const platformPostId = await graphRequest({
        stage: 'prepare',
        method: 'GET',
        path: `/${account.platformAccountId}/media?fields=id,caption,timestamp&limit=25`,
        accessToken,
      })
        .then((recent) => findSubmittedPost('instagram', readPosts(recent, 'caption', 'timestamp'), input))
        .catch(() => null);
      return { outcome: 'published', platformPostId };
    }
    case 'FINISHED':
      return { outcome: 'not_published', canRetry: true };
    case 'ERROR':
    case 'EXPIRED':
      return { outcome: 'not_published', canRetry: false };
    default:
      return { outcome: 'unknown' };
  }
}
