import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { SocialAccount } from '../models/SocialAccount';
import env from '../config/env';
import { getSocialAccountAccessToken } from './meta.service';

const FACEBOOK_GRAPH_HOST = 'https://graph.facebook.com';
const MAX_STATUS_POLLS = 5;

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

async function requestInstagram(
  path: string,
  accessToken: string,
  method: 'GET' | 'POST',
  fields?: Record<string, string>
): Promise<Record<string, unknown>> {
  const response = await fetch(`${FACEBOOK_GRAPH_HOST}/${env.META_API_VERSION}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: fields ? new URLSearchParams(fields) : undefined,
  });
  const body = await response.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw providerError('Instagram returned an invalid publishing response.');
  }

  if (!response.ok || typeof parsed !== 'object' || parsed === null) {
    throw providerError('Instagram publishing failed.', response.status >= 400 && response.status < 500 ? 400 : 502);
  }

  return parsed as Record<string, unknown>;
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

export async function publishInstagramContent(input: {
  workspaceId: Types.ObjectId;
  contentId: Types.ObjectId;
  socialAccountId: Types.ObjectId;
}): Promise<InstagramPublishResult> {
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
    platform: 'instagram',
  }).lean();

  if (!account) {
    throw providerError('Instagram account not found in this workspace.', 404);
  }

  const media = await Media.find({
    content: input.contentId,
    workspace: input.workspaceId,
  }).sort({ createdAt: 1 }).lean();

  if (media.length !== 1 || media[0].type !== 'image' || media[0].mimeType !== 'image/jpeg') {
    throw providerError('Instagram V1 publishing requires exactly one JPEG image.', 400);
  }

  const accessToken = await getSocialAccountAccessToken(
    input.socialAccountId.toHexString(),
    input.workspaceId.toHexString()
  );
  const container = await requestInstagram(
    `/${account.platformAccountId}/media`,
    accessToken,
    'POST',
    {
      image_url: media[0].url,
      caption: content.caption?.trim() ?? '',
    }
  );
  const containerId = typeof container.id === 'string' ? container.id : undefined;

  if (!containerId) {
    throw providerError('Instagram returned no media container ID.');
  }

  let statusCode = 'IN_PROGRESS';
  for (let attempt = 0; attempt < MAX_STATUS_POLLS; attempt += 1) {
    const status = await requestInstagram(
      `/${containerId}?fields=status_code`,
      accessToken,
      'GET'
    );
    statusCode = typeof status.status_code === 'string' ? status.status_code : '';
    if (statusCode === 'FINISHED') {
      break;
    }
    if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
      throw providerError('Instagram media container was not publishable.', 400);
    }
  }

  if (statusCode !== 'FINISHED') {
    throw providerError('Instagram media container did not finish processing.', 502);
  }

  const published = await requestInstagram(
    `/${account.platformAccountId}/media_publish`,
    accessToken,
    'POST',
    { creation_id: containerId }
  );
  const platformPostId = typeof published.id === 'string' ? published.id : undefined;

  if (!platformPostId) {
    throw providerError('Instagram returned no published media ID.');
  }

  return { platformPostId };
}
