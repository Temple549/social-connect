import env from '../../config/env';
import { log } from '../../config/logger';
import { publishingConfig } from '../../config/publishing';
import { signRequest } from '../meta-signature';
import { classifyMetaResponse, classifyNetworkError } from './classify-error';
import { PublishStage, unclearOutcome, PublishError } from './publish-error';

const GRAPH_HOST = 'https://graph.facebook.com';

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
  let response: Response;
  let text: string;
  const url = new URL(`${GRAPH_HOST}/${env.META_API_VERSION}${path}`);
  signRequest(url, accessToken);
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: fields ? new URLSearchParams(fields) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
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
