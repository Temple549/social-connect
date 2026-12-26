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
import { unclearOutcome } from './publishing/publish-error';

export async function publishFacebookContent(
  input: PublishInput,
  hooks: PublishHooks = noHooks
): Promise<PublishResult> {
  // A video that was accepted before must not be sent a second time
  if (hooks.containerId) return { isPreparing: true };
  const { text, media, account } = await loadPost(input, 'facebook');

  const accessToken = await accessTokenFor(input.socialAccountId, input.workspaceId);
  if (media[0]?.type === 'video') return sendVideo(account.pageId, media[0].url, text, accessToken, hooks);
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
 * Facebook loads the video from its address and answers with an ID before the video can be
 * watched. Whether it was published is asked later; see `outcomeOfVideo`.
 */
async function sendVideo(
  pageId: string,
  url: string,
  text: string,
  accessToken: string,
  hooks: PublishHooks
): Promise<PublishResult> {
  await hooks.beforeSubmit(text);
  const { id } = await graphRequest({
    stage: 'submit',
    method: 'POST',
    path: `/${pageId}/videos`,
    accessToken,
    fields: { file_url: url, description: text, access_token: accessToken },
    timeoutMs: publishingConfig.videoRequestTimeoutMs,
  });
  if (typeof id !== 'string' || !id) throw unclearOutcome();
  await hooks.saveAcceptedVideo(id);
  return { isPreparing: true };
}

/** Facebook's own words for the state of a video, from its Video API guides. */
const VIDEO_FAILED = new Set(['error', 'upload_failed', 'expired']);
const VIDEO_IN_PROGRESS = new Set(['uploading', 'upload_complete', 'processing']);

/** Ask about exactly the video that was accepted. */
async function outcomeOfVideo(
  videoId: string,
  accessToken: string,
  findPost: () => Promise<string | null>
): Promise<ReconcileResult> {
  const { status } = await graphRequest({
    stage: 'prepare',
    method: 'GET',
    path: `/${encodeURIComponent(videoId)}?fields=status`,
    accessToken,
  });
  const { video_status: state, publishing_phase: publishing } = (status ?? {}) as {
    video_status?: unknown;
    publishing_phase?: { status?: unknown } | null;
  };
  if (VIDEO_FAILED.has(String(state)) || publishing?.status === 'error') {
    return {
      outcome: 'not_published',
      canRetry: false,
      reason: {
        code: 'MEDIA_REJECTED',
        message: 'Facebook could not prepare this video, so it was not published. Export it as an MP4, or use another one.',
      },
    };
  }
  if (VIDEO_IN_PROGRESS.has(String(state))) return { outcome: 'preparing' };
  if (state !== 'ready') return { outcome: 'unknown' };
  // Comments and numbers belong to the post that shows the video. If it cannot be found by its
  // text, the video itself still leads there
  return { outcome: 'published', platformPostId: (await findPost().catch(() => null)) ?? videoId };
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
  const findPost = async () =>
    findSubmittedPost(
      'facebook',
      readPosts(
        await graphRequest({
          stage: 'prepare',
          method: 'GET',
          path: `/${account.pageId}/feed?fields=id,message,created_time&limit=100`,
          accessToken,
        }),
        'message',
        'created_time'
      ),
      input
    );
  if (input.containerId) return outcomeOfVideo(input.containerId, accessToken, findPost);
  const platformPostId = await findPost();
  return platformPostId ? { outcome: 'published', platformPostId } : { outcome: 'unknown' };
}

const COMMENT_FIELDS = 'id,message,from,created_time,can_comment';
const COMMENTS_PER_PAGE = 100;
const REPLIES_PER_COMMENT = 50;

function toProviderComment(item: Record<string, unknown>, isReply: boolean): ProviderComment[] {
  if (typeof item.id !== 'string') return [];
  const from = item.from as { id?: unknown; name?: unknown } | undefined;
  return [
    {
      id: item.id,
      message: typeof item.message === 'string' ? item.message : '',
      authorId: typeof from?.id === 'string' ? from.id : undefined,
      authorName: typeof from?.name === 'string' ? from.name : undefined,
      postedAt: parseProviderDate(item.created_time),
      canReply: !isReply && item.can_comment === true,
      replies: isReply ? [] : listIn(item.comments).items.flatMap((reply) => toProviderComment(reply, true)),
    },
  ];
}

/** Top-level comments, newest first, each with its replies. */
export async function fetchFacebookComments(postId: string, accessToken: string): Promise<ProviderComments> {
  const { items, complete } = await readMetaList({
    path: `/${postId}/comments`,
    query: {
      fields: `${COMMENT_FIELDS},comments.limit(${REPLIES_PER_COMMENT}){${COMMENT_FIELDS}}`,
      filter: 'toplevel',
      order: 'reverse_chronological',
      limit: String(COMMENTS_PER_PAGE),
    },
    accessToken,
    maxPages: MAX_COMMENT_PAGES,
  });
  return {
    comments: items.flatMap((item) => toProviderComment(item, false)),
    complete: complete && !items.some((item) => listIn(item.comments).after),
  };
}

export async function replyToFacebookComment(
  commentId: string,
  message: string,
  accessToken: string
): Promise<string> {
  return replyId(
    await metaRequest({ method: 'POST', path: `/${commentId}/comments`, fields: { message }, accessToken })
  );
}
