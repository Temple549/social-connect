<!-- Copied from the REA Agent Kit on 2026-12-23. The kit assumes a fresh rebuild; here it governs this existing repository. See "REA governs this repository" in ../DECISIONS.md for what differs. -->

# Quality Gates

A gate is passed only with recorded evidence. “Looks fine” and “the build works” are not evidence.

## Gate A — Discovery
- V1 scope matches the project charter.
- Official Meta documentation was checked recently and URLs/dates recorded.
- Account types, permissions, review requirements, supported post formats, comments, insights, limits, and deletion obligations are documented separately.
- Competitor observations are distinguished from inferred internals.
- Threat model, data lifecycle, deployment costs, and risks are documented.
- Open questions are visible; no critical unknown is disguised as a fact.
- Owner approval recorded before implementation.

## Gate B — Foundation
- Clean install from documented instructions succeeds.
- Strict typecheck, lint, formatting check, and tests run in CI.
- Secrets are excluded from Git; `.env.example` contains placeholders only.
- Health/readiness behavior is documented.
- No unrelated repository or machine configuration was changed.

## Gate C — Authentication and workspace
- Password hashing and session/cookie strategy reviewed.
- Authentication endpoints rate-limited.
- Password reset tokens are single-use, expiring, and stored safely.
- Protected endpoints reject unauthenticated users.
- Workspace ownership enforced server-side.
- Cross-workspace access tests pass for every protected resource family.
- Sensitive fields excluded from API responses and logs.

## Gate D — Meta connection
- OAuth state is unpredictable, expiring, bound to initiator, and single-use.
- Callback errors and replay attempts are handled safely.
- Tokens encrypted at rest and never returned to client.
- Token expiry/revocation/permission loss are represented.
- Facebook Page and Instagram account eligibility are tested independently.
- Disconnect and reauthorization behavior are defined.
- Required permissions and app-review status are documented.

## Gate E — Media and content
- Upload size and type restrictions enforced server-side.
- Actual content is validated where feasible; filenames/MIME declarations are not trusted.
- Upload failures and orphan cleanup tested.
- Workspace ownership enforced for media and content.
- Platform-specific validation is evidence-backed.
- Draft editing does not trigger publishing.

## Gate F — Scheduling and publishing
- Durable queue survives worker restart.
- All scheduled times are interpreted with an IANA timezone and persisted safely in UTC.
- DST boundary tests pass.
- Idempotency and duplicate prevention tested.
- Retry/backoff and terminal failure behavior tested.
- Cancellation/rescheduling races tested.
- Provider rate limits and token revocation handled.
- Real social mutations are excluded from automated tests.

## Gate G — Engagement and analytics
- Every displayed metric maps to a verified provider field and retrieval window.
- Missing permissions/data are represented as unavailable, not zero.
- Pagination, freshness, rate limits, and retention are handled.
- Workspace authorization is enforced.
- UI explains unsupported metrics and stale data.

## Gate H — Release
- Critical user journeys pass in end-to-end tests.
- Security and dependency reviews completed.
- Accessibility and responsive checks completed.
- Backup/restore and incident/recovery runbooks documented.
- Monitoring and alert thresholds defined.
- Production secrets/configuration reviewed.
- Owner explicitly approves production deployment and any real social account action.

## Required adversarial tests

At minimum, test:
- expired, revoked, malformed, and missing tokens;
- invalid/replayed/expired OAuth state;
- wrong workspace/user attempting access;
- duplicate publish requests and worker retry after timeout;
- worker crash/restart while jobs are pending or running;
- provider rate limiting and transient outages;
- unsupported media and media deletion;
- daylight-saving transitions and timezone changes;
- partial failure between Cloudinary, database, queue, and provider;
- missing Meta permissions and changed account eligibility.
