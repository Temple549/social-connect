import { publishingConfig } from '../config/publishing';
import { SocialAccount } from '../models/SocialAccount';
import type { ProviderComment, ProviderComments } from './comment.service';
import { MAX_COMMENT_PAGES, parseProviderDate, replyId } from './provider-comments';
import { listIn, metaRequest, readMetaList } from './meta-request';
import { graphRequest } from './publishing/graph-request';
import {
  accessTokenFor,
  findSubmittedPost,
  loadPost,
  noHooks,
  PublishHooks,
  PublishInput,
  PublishResult,
  readPosts,
  ReconcileInput,
  ReconcileResult,
} from './publishing/provider';
import { CONTAINER_PROBLEMS } from './publishing/classify-error';
import { PublishError, unclearOutcome } from './publishing/publish-error';

/** Meta asks for few checks. If the image is not ready by then, a later attempt continues. */
const CONTAINER_CHECKS = 2;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Why a container failed. Instagram puts the number of the error into its `status`. */
async function containerProblem(containerId: string, accessToken: string): Promise<number | undefined> {
  const { status } = await graphRequest({
    stage: 'prepare',
    method: 'GET',
    path: `/${containerId}?fields=status`,
    accessToken,
  }).catch(() => ({ status: undefined }));
  const found = /\b2207\d{3}\b/.exec(String(status ?? ''));
  return found ? Number(found[0]) : undefined;
}

async function containerStatus(containerId: string, accessToken: string): Promise<string> {
  const body = await graphRequest({
    stage: 'prepare',
    method: 'GET',
    path: `/${containerId}?fields=status_code`,
    accessToken,
  });
  return typeof body.status_code === 'string' ? body.status_code : '';
}

const COMMENT_FIELDS = 'id,text,timestamp,username,from';
/** Meta returns at most 50 comments per request. */
const COMMENTS_PER_PAGE = 50;

function toProviderComment(item: Record<string, unknown>, isReply: boolean): ProviderComment[] {
  if (typeof item.id !== 'string') return [];
  const from = item.from as { id?: unknown; username?: unknown } | undefined;
  const authorName = item.username ?? from?.username;
  return [
    {
      id: item.id,
      message: typeof item.text === 'string' ? item.text : '',
      authorId: typeof from?.id === 'string' ? from.id : undefined,
      authorName: typeof authorName === 'string' ? authorName : undefined,
      postedAt: parseProviderDate(item.timestamp),
      // Instagram refuses replies to hidden comments and adds replies to replies to the parent.
      canReply: !isReply && item.hidden !== true,
      replies: isReply ? [] : listIn(item.replies).items.flatMap((reply) => toProviderComment(reply, true)),
    },
  ];
}

/** Top-level comments, newest first, each with its replies. */
export async function fetchInstagramComments(mediaId: string, accessToken: string): Promise<ProviderComments> {
  const { items, complete } = await readMetaList({
    path: `/${mediaId}/comments`,
    query: {
      fields: `${COMMENT_FIELDS},hidden,replies.limit(${COMMENTS_PER_PAGE}){${COMMENT_FIELDS}}`,
      limit: String(COMMENTS_PER_PAGE),
    },
    accessToken,
    maxPages: MAX_COMMENT_PAGES,
  });
  return {
    comments: items.flatMap((item) => toProviderComment(item, false)),
    complete: complete && !items.some((item) => listIn(item.replies).after),
  };
}

export async function replyToInstagramComment(
  commentId: string,
  message: string,
  accessToken: string
): Promise<string> {
  return replyId(
    await metaRequest({ method: 'POST', path: `/${commentId}/replies`, fields: { message }, accessToken })
  );
}

export async function publishInstagramContent(
  input: PublishInput,
  hooks: PublishHooks = noHooks
): Promise<PublishResult> {
  const { text, media, account } = await loadPost(input, 'instagram');
  const accessToken = await accessTokenFor(input.socialAccountId, input.workspaceId);
  const accountPath = `/${account.platformAccountId}`;
  const [file] = media;
  const isVideo = file.type === 'video';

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
      fields: isVideo
        ? // Instagram publishes every video as a Reel. This one also appears among the posts
          { media_type: 'REELS', video_url: file.url, caption: text, share_to_feed: 'true' }
        : { image_url: file.instagram?.url ?? file.url, caption: text },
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
    const problem = isVideo ? await containerProblem(containerId, accessToken) : undefined;
    await hooks.saveContainer(null);
    if (isVideo && (status === 'EXPIRED' || CONTAINER_PROBLEMS.passing.has(problem!))) {
      throw new PublishError('retry', 'MEDIA_PROCESSING', 'Instagram could not prepare the video this time.');
    }
    if (isVideo) {
      throw new PublishError(
        'rejected',
        'MEDIA_REJECTED',
        CONTAINER_PROBLEMS.lasting.get(problem!) ??
          'Instagram could not prepare this video. Export it as an MP4 with H.264, or use another one.'
      );
    }
    throw new PublishError('rejected', 'MEDIA_REJECTED', 'Instagram could not process the image. Try another image.');
  }
  if (status !== 'FINISHED') {
    throw new PublishError('retry', 'MEDIA_PROCESSING', `Instagram is still ${isVideo ? 'preparing the video' : 'processing the image'}.`);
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
