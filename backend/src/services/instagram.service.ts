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

/** The public address of a post. Its ID alone cannot be turned into a link. */
export async function getInstagramPermalink(platformPostId: string, accessToken: string): Promise<string | null> {
  const { permalink } = await graphRequest({
    stage: 'prepare',
    method: 'GET',
    path: `/${encodeURIComponent(platformPostId)}?fields=permalink`,
    accessToken,
  });
  return typeof permalink === 'string' && permalink.startsWith('https://www.instagram.com/') ? permalink : null;
}

/** Ask Instagram what became of the container. Unlike Facebook, it can settle the outcome. */
export async function reconcileInstagramPublication(input: ReconcileInput): Promise<ReconcileResult> {
  const account = await SocialAccount.findOne({
    _id: input.socialAccountId,
    workspace: input.workspaceId,
    platform: 'instagram',
  }).lean();
  if (!account || !input.containerId) return { outcome: 'unknown' };

  const accessToken = await accessTokenFor(input.socialAccountId, input.workspaceId);
  // The container does not name the post it became, so look for it among recent posts.
  const findPost = async () =>
    findSubmittedPost(
      'instagram',
      readPosts(
        await graphRequest({
          stage: 'prepare',
          method: 'GET',
          path: `/${account.platformAccountId}/media?fields=id,caption,timestamp&limit=25`,
          accessToken,
        }),
        'caption',
        'timestamp'
      ),
      input
    );

  switch (await containerStatus(input.containerId, accessToken)) {
    case 'PUBLISHED':
      return { outcome: 'published', platformPostId: await findPost().catch(() => null) };
    case 'FINISHED': {
      // "Ready to publish" may only mean that a slow publication does not show yet. If
      // the list cannot be read, this throws and the outcome stays unknown.
      const platformPostId = await findPost();
      if (platformPostId) return { outcome: 'published', platformPostId };
      return input.lastCheck ? { outcome: 'not_published', canRetry: true } : { outcome: 'unknown' };
    }
    case 'ERROR':
    case 'EXPIRED':
      return { outcome: 'not_published', canRetry: false };
    default:
      return { outcome: 'unknown' };
  }
}
