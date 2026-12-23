import { Types } from 'mongoose';
import { Comment, IComment } from '../models/Comment';
import { Content } from '../models/Content';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import { getFacebookComments, replyToFacebookComment } from './facebook.service';
import { getInstagramComments, replyToInstagramComment } from './instagram.service';
import { getSocialAccountAccessToken } from './meta.service';

function serviceError(message: string, status = 404): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function parseProviderDate(value?: string): Date | undefined {
  const date = value ? new Date(value) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}

export async function syncFacebookComments(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId
): Promise<IComment[]> {
  const content = await Content.findOne({ _id: contentId, workspace: workspaceId }).lean();
  if (!content) {
    throw serviceError('Content not found in this workspace.');
  }

  const publication = await Publication.findOne({
    content: contentId,
    workspace: workspaceId,
    platform: 'facebook',
    status: 'published',
  }).lean();
  if (!publication?.platformPostId) {
    throw serviceError('Published Facebook content was not found in this workspace.');
  }

  const account = await SocialAccount.findOne({
    _id: publication.socialAccount,
    workspace: workspaceId,
    platform: 'facebook',
    status: 'connected',
  }).lean();
  if (!account) {
    throw serviceError('Facebook account not found in this workspace.');
  }

  const accessToken = await getSocialAccountAccessToken(
    publication.socialAccount.toHexString(),
    workspaceId.toHexString()
  );
  const providerComments = await getFacebookComments({
    platformPostId: publication.platformPostId,
    accessToken,
  });

  const comments: IComment[] = [];
  for (const providerComment of providerComments) {
    const comment = await Comment.findOneAndUpdate(
      {
        workspace: workspaceId,
        platform: 'facebook',
        platformCommentId: providerComment.id,
      },
      {
        $set: {
          content: contentId,
          publication: publication._id,
          socialAccount: publication.socialAccount,
          authorPlatformId: providerComment.from?.id,
          authorName: providerComment.from?.name,
          message: providerComment.message,
          status: 'active',
          canReply: providerComment.can_reply === true,
          postedAt: parseProviderDate(providerComment.created_time),
        },
        $setOnInsert: {
          workspace: workspaceId,
          platform: 'facebook',
          platformCommentId: providerComment.id,
        },
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    if (comment) {
      comments.push(comment);
    }
  }

  return comments;
}

export async function syncInstagramComments(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId
): Promise<IComment[]> {
  const content = await Content.findOne({ _id: contentId, workspace: workspaceId }).lean();
  if (!content) {
    throw serviceError('Content not found in this workspace.');
  }

  const publication = await Publication.findOne({
    content: contentId,
    workspace: workspaceId,
    platform: 'instagram',
    status: 'published',
  }).lean();
  if (!publication?.platformPostId) {
    throw serviceError('Published Instagram content was not found in this workspace.');
  }

  const account = await SocialAccount.findOne({
    _id: publication.socialAccount,
    workspace: workspaceId,
    platform: 'instagram',
    status: 'connected',
  }).lean();
  if (!account) {
    throw serviceError('Instagram account not found in this workspace.');
  }

  const accessToken = await getSocialAccountAccessToken(
    publication.socialAccount.toHexString(),
    workspaceId.toHexString()
  );
  const providerComments = await getInstagramComments({
    platformMediaId: publication.platformPostId,
    accessToken,
  });

  const comments: IComment[] = [];
  for (const providerComment of providerComments) {
    const comment = await Comment.findOneAndUpdate(
      {
        workspace: workspaceId,
        platform: 'instagram',
        platformCommentId: providerComment.id,
      },
      {
        $set: {
          content: contentId,
          publication: publication._id,
          socialAccount: publication.socialAccount,
          authorPlatformId: providerComment.from?.id,
          authorName: providerComment.from?.username,
          message: providerComment.text,
          status: 'active',
          canReply: true,
          postedAt: parseProviderDate(providerComment.timestamp),
        },
        $setOnInsert: {
          workspace: workspaceId,
          platform: 'instagram',
          platformCommentId: providerComment.id,
        },
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    if (comment) {
      comments.push(comment);
    }
  }

  return comments;
}

export async function replyToComment(input: {
  commentId: Types.ObjectId;
  workspaceId: Types.ObjectId;
  message: string;
}): Promise<IComment> {
  const message = input.message.trim();
  if (!message || message.length > 2_000) {
    throw serviceError('Reply message must contain 1 to 2000 characters.', 400);
  }

  const parent = await Comment.findOne({
    _id: input.commentId,
    workspace: input.workspaceId,
    status: 'active',
  }).lean();
  if (!parent) {
    throw serviceError('Comment not found in this workspace.');
  }

  if (!parent.canReply) {
    throw serviceError('This comment cannot be replied to.', 409);
  }

  const account = await SocialAccount.findOne({
    _id: parent.socialAccount,
    workspace: input.workspaceId,
    platform: parent.platform,
    status: 'connected',
  }).lean();
  if (!account) {
    throw serviceError('Social account not found in this workspace.');
  }

  const accessToken = await getSocialAccountAccessToken(
    parent.socialAccount.toHexString(),
    input.workspaceId.toHexString()
  );
  const result = parent.platform === 'facebook'
    ? await replyToFacebookComment({
      platformCommentId: parent.platformCommentId,
      message,
      accessToken,
    })
    : await replyToInstagramComment({
      platformCommentId: parent.platformCommentId,
      message,
      accessToken,
    });

  const reply = await Comment.create({
    workspace: input.workspaceId,
    content: parent.content,
    publication: parent.publication,
    socialAccount: parent.socialAccount,
    platform: parent.platform,
    platformCommentId: result.platformCommentId,
    parentComment: input.commentId,
    message,
    status: 'active',
    canReply: false,
    repliedAt: new Date(),
    postedAt: new Date(),
  });

  return reply;
}