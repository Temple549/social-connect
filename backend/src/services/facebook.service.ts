import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { SocialAccount } from '../models/SocialAccount';
import env from '../config/env';
import { getSocialAccountAccessToken } from './meta.service';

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

async function postFacebook(
  path: string,
  accessToken: string,
  fields: Record<string, string>
): Promise<{ id?: string; post_id?: string }> {
  const response = await fetch(`${FACEBOOK_GRAPH_HOST}/${env.META_API_VERSION}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(fields),
  });
  const body = await response.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw providerError('Facebook returned an invalid publishing response.');
  }

  if (!response.ok) {
    throw providerError('Facebook publishing failed.', response.status >= 400 && response.status < 500 ? 400 : 502);
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw providerError('Facebook returned an invalid publishing response.');
  }

  return parsed as { id?: string; post_id?: string };
}

export async function publishFacebookContent(input: {
  workspaceId: Types.ObjectId;
  contentId: Types.ObjectId;
  socialAccountId: Types.ObjectId;
}): Promise<FacebookPublishResult> {
  const content = await Content.findOne({
    _id: input.contentId,
    workspace: input.workspaceId,
  }).lean();

  if (!content) {
    throw providerError('Content not found in this workspace.', 404);
  }

  const account = await SocialAccount.findOne({
    _id: input.socialAccountId,
    workspace: input.workspaceId,
    platform: 'facebook',
  }).lean();

  if (!account) {
    throw providerError('Facebook account not found in this workspace.', 404);
  }

  const media = await Media.find({
    content: input.contentId,
    workspace: input.workspaceId,
  }).sort({ createdAt: 1 }).lean();

  if (media.length > 1) {
    throw providerError('Facebook publishing supports at most one media item.', 400);
  }

  if (media[0]?.type === 'video') {
    throw providerError('Facebook video publishing is deferred until resumable uploads are supported.', 400);
  }

  const accessToken = await getSocialAccountAccessToken(
    input.socialAccountId.toHexString(),
    input.workspaceId.toHexString()
  );
  const caption = content.caption?.trim() ?? '';
  const fields: Record<string, string> = media[0]
    ? { url: media[0].url, caption, access_token: accessToken }
    : { message: caption, access_token: accessToken };
  const result = await postFacebook(
    media[0] ? `/${account.pageId}/photos` : `/${account.pageId}/feed`,
    accessToken,
    fields
  );
  const platformPostId = result.id ?? result.post_id;

  if (!platformPostId) {
    throw providerError('Facebook returned no post ID.');
  }

  return { platformPostId };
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