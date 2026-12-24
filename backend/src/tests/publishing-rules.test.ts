/** Rules that need no database: states, error meaning and retry timing. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publishingConfig } from '../config/publishing';
import { publicationStatusSchema } from '../contracts';
import { classifyMetaResponse, classifyNetworkError, retryAfterMs } from '../services/publishing/classify-error';
import { assertEditable, canTransition, contentStatusFrom, sourcesOf } from '../services/publishing/state';
import { retryDelayMs } from '../services/publication-orchestrator.service';

const body = (code?: number, error_subcode?: number) => ({ error: { code, error_subcode, message: 'secret detail' } });

test('only the documented status changes are allowed', () => {
  const allowed = publicationStatusSchema.options.flatMap((from) =>
    publicationStatusSchema.options.filter((to) => canTransition(from, to)).map((to) => `${from}>${to}`)
  );
  assert.deepEqual(allowed.sort(), [
    'failed>pending', 'failed>queued',
    'needs_review>failed', 'needs_review>published',
    'pending>failed', 'pending>pending', 'pending>publishing', 'pending>queued',
    'publishing>failed', 'publishing>needs_review', 'publishing>published', 'publishing>queued',
    'queued>failed', 'queued>pending', 'queued>published', 'queued>publishing', 'queued>queued',
  ]);
  assert.throws(() => sourcesOf('publishing', ['needs_review']), /cannot go/);
  assert.throws(() => sourcesOf('queued', ['published']), /cannot go/);
});

test('a post shows what still needs attention first', () => {
  assert.equal(contentStatusFrom([]), 'draft');
  assert.equal(contentStatusFrom(['pending']), 'scheduled');
  assert.equal(contentStatusFrom(['published', 'published']), 'published');
  assert.equal(contentStatusFrom(['published', 'failed']), 'failed');
  assert.equal(contentStatusFrom(['failed', 'needs_review']), 'needs_review');
  assert.equal(contentStatusFrom(['needs_review', 'publishing']), 'publishing');
  for (const status of ['scheduled', 'queued', 'publishing', 'needs_review', 'published'] as const) {
    assert.throws(() => assertEditable(status), (error: { status?: number }) => error.status === 409);
  }
  assertEditable('draft');
  assertEditable('failed');
});

test('error responses are classified by what they mean for the post', () => {
  const cases: Array<[stage: 'prepare' | 'submit', http: number, code: number | undefined, subcode: number | undefined, kind: string, name: string]> = [
    ['submit', 429, undefined, undefined, 'retry', 'RATE_LIMITED'],
    ['submit', 400, 4, undefined, 'retry', 'RATE_LIMITED'],
    ['submit', 403, 32, undefined, 'retry', 'RATE_LIMITED'],
    ['submit', 400, 80001, undefined, 'retry', 'RATE_LIMITED'],
    ['submit', 400, 4, 2207051, 'rejected', 'BLOCKED_BY_META'],
    ['submit', 400, 9, 2207042, 'rejected', 'DAILY_LIMIT_REACHED'],
    ['submit', 400, 190, 463, 'auth', 'RECONNECT_REQUIRED'],
    ['submit', 401, undefined, undefined, 'auth', 'RECONNECT_REQUIRED'],
    ['submit', 403, 200, undefined, 'rejected', 'PERMISSION_DENIED'],
    ['submit', 400, 10, undefined, 'rejected', 'PERMISSION_DENIED'],
    ['submit', 400, 100, undefined, 'rejected', 'REJECTED_BY_META'],
    ['submit', 400, 506, undefined, 'rejected', 'DUPLICATE_POST'],
    ['submit', 400, 9007, 2207027, 'retry', 'MEDIA_PROCESSING'],
    // Unclear: these may arrive after the post was created
    ['submit', 500, undefined, undefined, 'ambiguous', 'OUTCOME_UNKNOWN'],
    ['submit', 503, 2, undefined, 'ambiguous', 'OUTCOME_UNKNOWN'],
    ['submit', 400, 1, undefined, 'ambiguous', 'OUTCOME_UNKNOWN'],
    ['submit', 408, undefined, undefined, 'ambiguous', 'OUTCOME_UNKNOWN'],
    ['submit', 400, 24, 2207008, 'ambiguous', 'OUTCOME_UNKNOWN'],
    // The same faults before anything can be public are safe to repeat
    ['prepare', 500, undefined, undefined, 'retry', 'META_UNAVAILABLE'],
    ['prepare', 400, -1, 2207001, 'retry', 'META_UNAVAILABLE'],
    ['prepare', 400, 9004, 2207052, 'rejected', 'MEDIA_REJECTED'],
    ['prepare', 400, 36003, 2207009, 'rejected', 'MEDIA_REJECTED'],
    ['prepare', 400, 36000, 2207004, 'rejected', 'MEDIA_REJECTED'],
    ['submit', 400, 25, 2207050, 'rejected', 'ACCOUNT_RESTRICTED'],
  ];
  for (const [stage, http, code, subcode, kind, name] of cases) {
    const error = classifyMetaResponse(stage, http, body(code, subcode));
    assert.deepEqual([error.kind, error.code], [kind, name], `${stage} ${http} ${code}/${subcode}`);
    assert.ok(!error.message.includes('secret'));
  }
  assert.equal(classifyMetaResponse('submit', 502, undefined).kind, 'ambiguous');
});

test('a lost connection is unclear only after something may have been sent', () => {
  const failure = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: { code } });
  assert.equal(classifyNetworkError('submit', failure('ECONNRESET')).kind, 'ambiguous');
  assert.equal(classifyNetworkError('submit', new DOMException('late', 'TimeoutError')).kind, 'ambiguous');
  assert.equal(classifyNetworkError('submit', failure('ENOTFOUND')).kind, 'retry');
  assert.equal(classifyNetworkError('submit', failure('ECONNREFUSED')).kind, 'retry');
  assert.equal(classifyNetworkError('prepare', failure('ECONNRESET')).kind, 'retry');
});

test('waits come from Meta when it gives them, and grow with jitter when it does not', () => {
  assert.equal(retryAfterMs(new Headers({ 'Retry-After': '90' })), 90_000);
  assert.equal(retryAfterMs(new Headers({ 'Retry-After': 'Wed, 23 Dec 2026 10:01:00 GMT' }), Date.parse('2026-12-23T10:00:00Z')), 60_000);
  assert.equal(
    retryAfterMs(new Headers({ 'X-Business-Use-Case-Usage': '{"1":[{"estimated_time_to_regain_access":19}]}' })),
    19 * 60_000
  );
  assert.equal(retryAfterMs(new Headers({ 'X-Business-Use-Case-Usage': 'not json' })), undefined);

  const { retryBaseMs, retryMaxMs } = publishingConfig;
  assert.deepEqual([retryDelayMs(1, 0, 0), retryDelayMs(1, 0, 1)], [retryBaseMs / 2, retryBaseMs]);
  assert.equal(retryDelayMs(3, 0, 1), retryBaseMs * 4);
  assert.equal(retryDelayMs(20, 0, 1), retryMaxMs);
  assert.ok(retryDelayMs(1, 600_000, 0) >= 600_000, 'never sooner than Meta asked');
});
