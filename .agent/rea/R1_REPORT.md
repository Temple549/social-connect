# Implementation Report — R1 One API Contract

- Date: 2026-12-23
- Branch: `feat/r1-api-contract`, on top of `chore/r0-safe-baseline` (not pushed; `main` untouched)
- Status: **PASS for the approved scope. Waiting for owner approval before R2.**
- Specification: [R1_SPEC.md](R1_SPEC.md)

## Result

All 43 endpoints are defined once, in Zod, in `backend/src/contracts/`. That definition validates requests, checks responses before they are sent, types the frontend client, generates the API docs and drives the tests.

**No live service was tested.** Meta and Cloudinary were replaced at the network boundary, in tests only. Nothing here shows that Meta connection, publishing, comments or insights work against the real platforms.

## By module

### Accounts

- **Problem:** the list was a bare array while the UI read `.accounts`, so connected accounts never appeared and publishing was blocked.
- **Contract:** `{ data: SocialAccount[] }`. `id` is ours; Meta's IDs are display-only. `tokenExpiresAt: null` means Meta did not say.
- **Backend:** `meta-status`, `meta-account`, `meta-disconnect`, `meta-connect`, `meta-callback` and `ad-account-*` controllers. Meta's own error text is no longer returned or logged.
- **Frontend:** `lib/api/social-accounts.ts`, Accounts page, OAuth callback and selection pages.
- **Evidence:** 4 backend contract tests, 2 screen tests, and the browser showing both seeded accounts.

### Publishing

- **Problem:** "Publish Now" sent the current time and was always refused. A post in progress crashed the status view, and failure reasons were hidden. Captions could not be cleared.
- **Contract:** `scheduledAt` is `"now"` or a future time, and is always required. Publication states are pending, publishing, published and failed, with `error: { message, code }`.
- **Backend:** `content`, `publication` and `media` controllers; `content.service.ts`.
- **Frontend:** `lib/api/content.ts`, `lib/api/media.ts`, `PublishModal`, `PublicationStatus`, content pages with paging.
- **Evidence:** 4 backend tests, 3 screen tests. In the browser, Publish Now moved a draft to Scheduled with a Pending publication. **It was queued only; no worker ran and nothing was published.**

### Comments

- **Problem:** `_id` instead of `id` and no comment time, so the screen crashed and replies went to `undefined`.
- **Contract:** `{ data, pagination }`, with `postedAt` and `authorName` that can be `null`, and `canReply`.
- **Backend:** `comment` controller; `comment.service.ts` now stores the platform's time in a new optional field, `postedAt`.
- **Frontend:** `lib/api/comments.ts`, `Comments`, Comments page. Reply is offered only when allowed.
- **Evidence:** 2 backend tests, 2 screen tests, and a reply accepted in the browser with Meta replaced.

### Analytics

- **Problem:** mismatched names crashed both screens, repeated readings were added together, and ads sync sent Meta's ID instead of ours.
- **Contract:** `Metric` has `name`, `value`, `period` and `measuredAt`. Missing campaign values are `null`, not zero.
- **Backend:** `analytics`, `insights` and `campaign` controllers and services, now paginated.
- **Frontend:** `lib/api/analytics.ts`, `lib/api/campaigns.ts`, `lib/analytics/totals.ts`, `AnalyticsOverview`, `ContentInsights`, `CampaignsList`.
- **Evidence:** 2 backend tests, 4 frontend tests. In the browser, two readings of 900 and 1,500 show as 1,500, not 2,400, and ads sync imported two campaigns.

## Contract changes

| Area | Before | After |
|---|---|---|
| Success | Objects, bare arrays, `{ message }`, `{ success, data }` | `{ data }` |
| Growing lists | Unbounded, or silently cut at 100 or 500 | `{ data, pagination }`; 20 by default, 100 at most |
| Errors | Three formats | `{ error: { code, message, data? } }` |
| Expected mistakes | Often 500 | 400, 404, 409, 413, 429 |
| Unknown route | HTML | 404 in the standard format |
| Dates and missing values | Mixed; often left out | ISO 8601 UTC; `null` |

**Breaking change:** deploy the backend and frontend together.

### Behaviour to know about

- Captions over 2,200 characters are now refused. This limit was documented but never enforced.
- First names are limited to 20 characters and last names to 50. The database already refused longer ones, with a 500.
- An expired session now returns the user to sign-in with an explanation, instead of failing on every screen.
- Retrying a missing dead-letter job returns 404 instead of 400. Unhealthy queues return the standard 503 error.

## Files modified

Main change: `ad1c9d0`. Follow-up fix: `cd3dbd1`. Full list: `git diff --stat chore/r0-safe-baseline`.

- **New, backend:** `contracts/`, `app.ts` (split from `server.ts` so tests can run the real app), `utils/respond.ts`, `utils/serializers.ts`, `utils/pagination.ts`, `scripts/sync-contracts.mjs`.
- **New, frontend:** `lib/contracts/` (generated), `lib/analytics/totals.ts`, `components/ui/Pager.tsx`, `tests/`, `vitest.config.mts`.
- **Rewritten, backend:** every controller, route wiring, the validation and error middleware, `config/swagger.ts`.
- **Removed:** `backend/src/schemas/` (moved into the contract); `swagger-jsdoc` and `zod-to-json-schema` (docs are generated directly).
- **Removed tests:** `content-response-contract`, `oauth-response-contract` and `ad-accounts-route` (14 tests). They only checked objects built inside the test (H9) and are replaced by tests of the real API.

## Test results

| Check | Result |
|---|---|
| Backend tests | 177 of 177 PASS (172 before R1), including 20 contract tests over real HTTP, MongoDB and Redis |
| Contract tests against the old code | 0 of 19 passed, as intended |
| Planted faults: missing envelope, `_id` for `id`, leaked Meta text | All three caught |
| Frontend tests | 21 of 21 PASS (there were none before) |
| Type checks, frontend lint, both builds | PASS |
| Same steps from a clean Node 20 checkout | PASS, before the last frontend fix and its test were added |
| Server start, production and dev mode | PASS |
| Browser check with seeded data | PASS for all four modules, session expiry and sign-in |
| GitHub Actions | NOT RUN: nothing was pushed |
| Playwright | NOT RUN: still broken (H9, R6) |
| Real Meta, Cloudinary, Resend, Atlas | **NOT RUN** |

The browser check found a fault the tests had missed: with an error showing, Enter pressed "Try Again" instead of signing in. Fixed. The simulated browser cannot reproduce it, so the test checks its cause.

## Remaining issues

**Listed under R1 in the roadmap, but outside the approved objective, so not started:** session renewal (users are still signed out after 10 minutes), the email verification page, a unique workspace owner, and the suspended-user check.

**Found during R1:**
1. Mongoose 9 warns that the `new` update option is deprecated. It still works.
2. "View Post" for Instagram builds its link from Meta's media ID, which is probably not the ID Instagram uses in links.
3. A reply is saved but not shown afterwards, because the list contains only top-level comments from Meta.
4. The Comments page offers only the 100 newest published posts.
5. On medium-width windows the "Ads" link overlaps the workspace name.

**Unchanged from the audit:** OAuth still returns to the backend instead of the app (C1), so **a real account still cannot be connected through the UI**. Also token lifetime and permissions (H1, H2), lost jobs and retries (C4, H3, H4), metric names (H7) and Docker (C5).

## Risks

- Deploying only one half breaks the app.
- Any other client of this API would break. None is known.
- "Publish Now" now reaches the queue. Until R3, a Redis failure can leave a post stuck as scheduled.
- New development-only test tools add advisories (`jsdom`, `parse5`). They are not in the shipped app. Versions that clear them need Node 22; CI and Docker use 20.

## Recommended next milestone

**R2 — Meta connection.** It fixes the OAuth return path, token lifetime and missing permissions, which together stop any real account from being connected. It needs a Meta app with the redirect URL registered, and a test Page and Instagram account.
