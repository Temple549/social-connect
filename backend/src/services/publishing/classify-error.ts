import { PublishError, PublishStage, unclearOutcome } from './publish-error';

/** App, user, Page, custom and Instagram limits. Meta often sends these with HTTP 400. */
const RATE_LIMIT_CODES = new Set([4, 17, 32, 341, 613, 80001, 80002]);
/** "Possibly temporary" errors that do not say whether the call took effect. */
const SERVER_FAULT_CODES = new Set([-2, -1, 1, 2]);
const TOKEN_CODES = new Set([102, 190]);

const SUBCODE = {
  suspectedSpam: 2207051,
  dailyLimit: 2207042,
  temporaryPublishFailure: 2207008,
  mediaNotReady: 2207027,
  accountRestricted: 2207050,
} as const;

/** Instagram's image problems that the user can fix. */
const MEDIA_PROBLEMS = new Map([
  [2207004, 'The image is too large for Instagram. Use one under 8 MB.'],
  [2207005, 'Instagram does not support this image format. Use a JPEG.'],
  [2207009, 'Instagram does not accept this image shape. Use one between 4:5 (portrait) and 1.91:1 (landscape).'],
  [2207052, 'Instagram could not load the image. Upload it again, then reschedule.'],
]);

interface MetaErrorBody {
  code?: number;
  subcode?: number;
}

function readError(body: unknown): MetaErrorBody {
  const error = (body as { error?: { code?: unknown; error_subcode?: unknown } } | null)?.error;
  const number = (value: unknown) =>
    value === undefined || value === null || Number.isNaN(Number(value)) ? undefined : Number(value);
  return { code: number(error?.code), subcode: number(error?.error_subcode) };
}

/** How long Meta asks us to wait: Retry-After, or its usage header (in minutes). */
export function retryAfterMs(headers: Headers, now = Date.now()): number | undefined {
  const waits: number[] = [];

  const retryAfter = headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    waits.push(Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - now);
  }

  const usage = headers.get('x-business-use-case-usage');
  if (usage) {
    try {
      for (const entries of Object.values(JSON.parse(usage) as Record<string, unknown>)) {
        for (const entry of Array.isArray(entries) ? entries : []) {
          waits.push(Number(entry?.estimated_time_to_regain_access) * 60_000);
        }
      }
    } catch {
      // The header is only a hint.
    }
  }

  const longest = Math.max(0, ...waits.filter(Number.isFinite));
  return longest > 0 ? longest : undefined;
}

/** Decide what an error response from Meta means for the post. */
export function classifyMetaResponse(
  stage: PublishStage,
  httpStatus: number,
  body: unknown,
  headers: Headers = new Headers()
): PublishError {
  const { code, subcode } = readError(body);
  const details = { httpStatus, providerCode: code };
  const rejected = (name: string, message: string) =>
    new PublishError('rejected', name, message, details);

  if (subcode === SUBCODE.suspectedSpam || code === 368) {
    return rejected('BLOCKED_BY_META', 'Meta blocked this post as possible spam or a policy problem.');
  }
  if (subcode === SUBCODE.dailyLimit) {
    return rejected('DAILY_LIMIT_REACHED', 'Instagram’s daily posting limit is reached. Reschedule for tomorrow.');
  }
  if (subcode === SUBCODE.accountRestricted) {
    return rejected('ACCOUNT_RESTRICTED', 'Instagram has restricted this account. Open the Instagram app and follow its instructions, then reschedule.');
  }
  const mediaProblem = subcode === undefined ? undefined : MEDIA_PROBLEMS.get(subcode);
  if (mediaProblem) return rejected('MEDIA_REJECTED', mediaProblem);
  if (httpStatus === 429 || (code !== undefined && RATE_LIMIT_CODES.has(code))) {
    return new PublishError('retry', 'RATE_LIMITED', 'Meta is limiting requests.', {
      ...details,
      retryAfterMs: retryAfterMs(headers),
    });
  }
  if (httpStatus === 401 || (code !== undefined && TOKEN_CODES.has(code))) {
    return new PublishError(
      'auth',
      'RECONNECT_REQUIRED',
      'Meta no longer accepts this connection. Reconnect the account, then reschedule.',
      details
    );
  }
  if (httpStatus === 403 || code === 10 || (code !== undefined && code >= 200 && code <= 299)) {
    return rejected('PERMISSION_DENIED', 'This account does not have permission to publish. Reconnect it and allow every permission.');
  }
  if (code === 506) {
    return rejected('DUPLICATE_POST', 'Facebook refused the post because it repeats the previous one. Change the text and reschedule.');
  }
  if (subcode === SUBCODE.mediaNotReady) {
    return new PublishError('retry', 'MEDIA_PROCESSING', 'Instagram is still processing the image.', details);
  }

  const serverFault =
    httpStatus >= 500 ||
    httpStatus === 408 ||
    subcode === SUBCODE.temporaryPublishFailure ||
    (code !== undefined && SERVER_FAULT_CODES.has(code));
  if (serverFault) {
    return stage === 'submit'
      ? unclearOutcome(details)
      : new PublishError('retry', 'META_UNAVAILABLE', 'Meta is temporarily unavailable.', details);
  }

  return rejected('REJECTED_BY_META', 'Meta rejected the post. Check the text and image, then reschedule.');
}

/** Failures that happen before anything can leave this machine. */
const NEVER_SENT = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT']);

/** Decide what a network failure means. After sending, silence is not proof of failure. */
export function classifyNetworkError(stage: PublishStage, error: unknown): PublishError {
  const code = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  return stage === 'submit' && !(typeof code === 'string' && NEVER_SENT.has(code))
    ? unclearOutcome()
    : new PublishError('retry', 'META_UNREACHABLE', 'Meta could not be reached.');
}
