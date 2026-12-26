import env from '../../config/env';
import { log } from '../../config/logger';
import { publishingConfig } from '../../config/publishing';
import { signRequest } from '../meta-signature';
import { classifyMetaResponse, classifyNetworkError } from './classify-error';
import { PublishStage, unclearOutcome, PublishError } from './publish-error';

const GRAPH_HOST = 'https://graph.facebook.com';

/** Send a request to Meta. Every failure is thrown as a PublishError. */
async function send(stage: PublishStage, url: URL, init: RequestInit): Promise<Record<string, unknown>> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, init);
    text = await response.text();
  } catch (error) {
    throw classifyNetworkError(stage, error);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }

  if (!response.ok) {
    const failure = classifyMetaResponse(stage, response.status, body, response.headers ?? undefined);
    // Meta's own text can hold account details, so only codes are logged.
    log.warn('Meta request failed', { stage, result: failure.code, ...failure.details });
    throw failure;
  }
  if (typeof body !== 'object' || body === null) {
    throw stage === 'submit'
      ? unclearOutcome({ httpStatus: response.status })
      : new PublishError('retry', 'META_UNAVAILABLE', 'Meta returned an unreadable response.');
  }
  return body as Record<string, unknown>;
}

/** Call the Graph API. Every failure is thrown as a PublishError. */
export async function graphRequest(input: {
  stage: PublishStage;
  method: 'GET' | 'POST';
  /** Path below the API version. IDs from Meta or the client must already be encoded. */
  path: string;
  accessToken: string;
  fields?: Record<string, string>;
  timeoutMs?: number;
}): Promise<Record<string, unknown>> {
  const { stage, method, path, accessToken, fields, timeoutMs = publishingConfig.requestTimeoutMs } = input;
  const url = new URL(`${GRAPH_HOST}/${env.META_API_VERSION}${path}`);
  signRequest(url, accessToken);
  return send(stage, url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: fields ? new URLSearchParams(fields) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

const UPLOAD_HOST = 'https://rupload.facebook.com';

/**
 * Let Facebook load the file of a Reel from its public address. Nothing becomes public by this, so
 * every failure may be repeated. The address is built here, as Meta documents it, and not taken from
 * an answer: the Page token goes there.
 */
export async function letFacebookLoadReel(reelId: string, fileUrl: string, accessToken: string): Promise<void> {
  const url = new URL(`${UPLOAD_HOST}/video-upload/${env.META_API_VERSION}/${encodeURIComponent(reelId)}`);
  const notLoaded = (details?: PublishError['details']) =>
    new PublishError('retry', 'VIDEO_NOT_LOADED', 'Facebook could not load the video.', details);
  try {
    const { success } = await send('prepare', url, {
      method: 'POST',
      headers: { Authorization: `OAuth ${accessToken}`, file_url: fileUrl },
      signal: AbortSignal.timeout(publishingConfig.videoRequestTimeoutMs),
    });
    if (success !== true) throw notLoaded();
  } catch (error) {
    // This host has error names of its own, without the numbers that are known here
    if (error instanceof PublishError && error.code === 'REJECTED_BY_META') throw notLoaded(error.details);
    throw error;
  }
}
