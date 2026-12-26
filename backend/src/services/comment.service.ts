import { Types } from 'mongoose';
import type { Platform } from '../contracts';
import { ConflictError, NotFoundError } from '../errors';
import { Comment, IComment } from '../models/Comment';
import { describePage, Page, PageRequest } from '../utils/pagination';
import { fetchFacebookComments, replyToFacebookComment } from './facebook.service';
import { fetchInstagramComments, replyToInstagramComment } from './instagram.service';
import { findPublishedPost, PublishedPost, withAccountOf } from './published-post';

export type StoredComment = IComment & { _id: Types.ObjectId };
export type CommentWithReplies = StoredComment & { replies: StoredComment[] };

/** A comment as a platform reports it, in one shape for both. */
export interface ProviderComment {
  id: string;
  /** Empty for a sticker or photo without text. */
  message: string;
  authorId?: string;
  authorName?: string;
  postedAt?: Date;
  canReply: boolean;
  replies: ProviderComment[];
}

export interface ProviderComments {
  comments: ProviderComment[];
  /** False when something was left out, so absence proves nothing. */
  complete: boolean;
}

/** A reply of ours can take a moment to appear in Meta's list. */
const NEW_COMMENT_GRACE_MS = 5 * 60_000;

async function saveComments(
  post: PublishedPost,
  comments: ProviderComment[],
  parentOf: (comment: ProviderComment) => Types.ObjectId | undefined
): Promise<void> {
  if (comments.length === 0) return;
  const { workspace, platform } = post;
  const operations = comments.map((comment) => {
    const parentComment = parentOf(comment);
    return {
      updateOne: {
        filter: { workspace, platform, platformCommentId: comment.id },
        update: {
          $set: {
            content: post.content,
            publication: post._id,
            socialAccount: post.socialAccount,
            message: comment.message,
            status: 'active' as const,
            canReply: comment.canReply,
            ...(parentComment ? { parentComment } : {}),
            ...(comment.authorId ? { authorPlatformId: comment.authorId } : {}),
            ...(comment.authorName ? { authorName: comment.authorName } : {}),
            ...(comment.postedAt ? { postedAt: comment.postedAt } : {}),
          },
        },
        upsert: true,
      },
    };
  });
  try {
    await Comment.bulkWrite(operations, { ordered: false });
  } catch (error) {
    // Two reads at once can both try to insert the same comment. The second time it exists.
    if ((error as { code?: unknown }).code !== 11000) throw error;
    await Comment.bulkWrite(operations, { ordered: false });
  }
}

/** Bring the stored comments of a post in line with the platform. Returns how many there are. */
export async function syncComments(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId,
  platform: Platform
): Promise<number> {
  const post = await findPublishedPost(contentId, workspaceId, platform);
  const startedAt = Date.now();
  const fetchComments = platform === 'facebook' ? fetchFacebookComments : fetchInstagramComments;
  const { comments, complete } = await withAccountOf(post, (accessToken) =>
    fetchComments(post.platformPostId, accessToken)
  );

  await saveComments(post, comments, () => undefined);
  const withReplies = comments.filter(({ replies }) => replies.length > 0);
  const parents = await Comment.find({
    workspace: workspaceId,
    platform,
    platformCommentId: { $in: withReplies.map(({ id }) => id) },
  })
    .select('platformCommentId')
    .lean<StoredComment[]>();
  const idOf = new Map(parents.map((parent) => [parent.platformCommentId, parent._id]));
  const parentOf = new Map(
    withReplies.flatMap(({ id, replies }) => replies.map((reply) => [reply, idOf.get(id)] as const))
  );
  const replies = [...parentOf.keys()];
  await saveComments(post, replies, (reply) => parentOf.get(reply));

  if (complete) {
    await Comment.updateMany(
      {
        workspace: workspaceId,
        publication: post._id,
        status: 'active',
        platformCommentId: { $nin: [...comments, ...replies].map(({ id }) => id) },
        createdAt: { $lt: new Date(startedAt - NEW_COMMENT_GRACE_MS) },
      },
      { $set: { status: 'deleted' } }
    );
  }
  return comments.length + replies.length;
}

/**
 * One page of comments, newest first, each with its replies. The first page is read from
 * the platform; the others come from what that stored, so pages do not shift.
 */
export async function listComments(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId,
  platform: Platform,
  page: PageRequest
): Promise<Page<CommentWithReplies>> {
  if (page.page === 1) await syncComments(contentId, workspaceId, platform);
  const post = await findPublishedPost(contentId, workspaceId, platform);

  const scope = { workspace: workspaceId, publication: post._id, status: 'active' as const };
  const filter = { ...scope, parentComment: { $exists: false } };
  const [comments, total] = await Promise.all([
    Comment.find(filter)
      .sort({ postedAt: -1, _id: -1 })
      .skip((page.page - 1) * page.limit)
      .limit(page.limit)
      .lean<StoredComment[]>(),
    Comment.countDocuments(filter),
  ]);
  const replies = await Comment.find({ ...scope, parentComment: { $in: comments.map(({ _id }) => _id) } })
    .sort({ postedAt: 1, _id: 1 })
    .lean<StoredComment[]>();

  return {
    items: comments.map((comment) => ({
      ...comment,
      replies: replies.filter((reply) => reply.parentComment?.equals(comment._id)),
    })),
    pagination: describePage(page, total),
  };
}

/** Reply publicly to a comment. */
export async function replyToComment(input: {
  contentId: Types.ObjectId;
  commentId: Types.ObjectId;
  workspaceId: Types.ObjectId;
  message: string;
}): Promise<StoredComment> {
  const parent = await Comment.findOne({
    _id: input.commentId,
    content: input.contentId,
    workspace: input.workspaceId,
    status: 'active',
  }).lean<StoredComment>();
  if (!parent) {
    throw new NotFoundError('Comment not found in this workspace.', 'Comment');
  }
  if (!parent.canReply) {
    throw new ConflictError('This comment cannot be replied to.');
  }

  const post = await findPublishedPost(parent.content, input.workspaceId, parent.platform);
  const send = parent.platform === 'facebook' ? replyToFacebookComment : replyToInstagramComment;
  const { platformCommentId, authorName } = await withAccountOf(post, async (accessToken, account) => ({
    platformCommentId: await send(parent.platformCommentId, input.message, accessToken),
    authorName: account.accountName,
  }));

  // The reply is public now. A sync may already have stored it, so this must not insist on
  // creating it: an error here would invite the user to send it again.
  const reply = await Comment.findOneAndUpdate(
    { workspace: input.workspaceId, platform: parent.platform, platformCommentId },
    {
      $set: {
        content: parent.content,
        publication: parent.publication,
        socialAccount: post.socialAccount,
        parentComment: parent._id,
        message: input.message,
        status: 'active',
        canReply: false,
        repliedAt: new Date(),
      },
      $setOnInsert: { authorName, postedAt: new Date() },
    },
    { returnDocument: 'after', upsert: true, runValidators: true }
  ).lean<StoredComment>();
  return reply!;
}
