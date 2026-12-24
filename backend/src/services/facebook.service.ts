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
  readPosts,
  ReconcileInput,
  ReconcileResult,
} from './publishing/provider';
import { PublishError, unclearOutcome } from './publishing/publish-error';

export interface FacebookPublishResult {
  platformPostId: string;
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
