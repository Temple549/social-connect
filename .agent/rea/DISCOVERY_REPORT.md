# Phase 0 — Discovery Report (existing application)

- Date: 2026-12-23
- Agent/model: Claude Code (Opus 5.6)
- Repository path: `C:\Social-connect`, branch `docs/rea-phase0-audit` (HEAD `3719616` plus a large uncommitted working tree)
- REA tools actually available: **none**. The kit is Markdown only (rules, loop, gates, skills, templates). It ships no executables, so this used the kit's "clearly labelled manual research method": code reading, isolated checks and targeted reproductions.
- Status: **awaiting owner approval. No application code was changed.**

Evidence labels: **[V]** verified by running code · **[C]** confirmed by reading code on both sides · **[I]** inferred · **[U]** unknown / not run.

## 1. Executive summary

Social Connect is a substantial, well-structured application, not a skeleton. Layering, workspace scoping, token encryption, OAuth state handling and media validation are sound and should be kept.

However, `STATE.md`, `TASKS.md` and `NEXT_STEPS.md` overstate completion. The core journey (connect account → publish → see result) **cannot be completed through the UI**. Several independent defects each block it, and most come from the frontend and backend disagreeing about response shapes. TypeScript cannot catch this because the frontend types are written by hand.

The project's own QA reports say Meta connection and publishing were never exercised, which is why these defects went unnoticed.

## 2. Methodology and instruction conflicts

Master workflow: `REA_EXECUTION_LOOP.md` — Orient → Investigate → Evidence → Specify → Risk review → **Approval gate** → Implement → Verify → Compare → Correct → Document → Report. `QUALITY_GATES.md` (A–H) decides whether a phase has passed.

| Topic | REA kit | Existing project | Handling |
|---|---|---|---|
| Target repository | Fresh `C:\Social-Connect-Rebuild`; never touch `C:\Social-connect` (D-001) | Continue the existing app | Owner's instruction wins. Needs a superseding decision |
| Instructions file | Root `AGENTS.md` | No `AGENTS.md`; uses `.agent/AGENT.md` + `LOOP.md` | Keep `.agent/` as the source of truth; add REA gates on top |
| Continuing between tasks | Never enter the next phase without approval | `LOOP.md` step 11 continues automatically | Use the stricter REA rule |
| Ads monitoring | Not in V1 charter | In V1, partly built | Keep; owner to confirm |
| Repo layout | `apps/web`, `apps/api`, `apps/worker` | `frontend/`, `backend/` | Keep the existing layout |

### Using REA with Claude Code

1. Claude Code reads `CLAUDE.md`, not `AGENT.md`. Add a short root `CLAUDE.md` importing `.agent/AGENT.md`, `.agent/STATE.md` and the REA loop and gates.
2. Copy the kit's loop, gates, standards and templates into `.agent/rea/`, editing the "fresh rebuild" wording.
3. The kit's `SKILL.md` files have no YAML front matter (`name`, `description`), so Claude Code will not discover them as skills until it is added and they live in `.claude/skills/`.
4. Use one approved feature spec per slice, with plan mode as the approval gate.

## 3. Architecture as built

```text
Browser ── Next.js 15 App Router (frontend/, JWT in localStorage, React Query)
   │  REST /api/v1, Bearer token
Express 5 API (backend/) ── routes → middleware → controllers → services → models
   ├─ MongoDB / Mongoose      15 collections, workspace-scoped
   ├─ Cloudinary              media storage
   ├─ Meta Graph API v26.0    OAuth, publishing, comments, insights, ads
   ├─ Resend                  verification and reset email
   └─ Redis / BullMQ          workers run inside the API process
        scheduled-publishing · analytics-sync · comment-sync · dead-letter
```

- **Tenancy:** JWT → `userId` → `Workspace.findOne({ owner })` → `req.workspaceId` → scoped queries. The client never supplies the workspace.
- **Publishing:** `Content` (draft/scheduled/published) has one `Publication` per platform (pending/publishing/published/failed), unique on workspace + content + platform.
- **Tokens:** AES-256-GCM at rest, `select: false`.
- **OAuth state:** HMAC-signed, stored hashed, 10-minute expiry, single use, bound to user and workspace.
- **Models:** User, Workspace, PasswordResetToken, EmailVerificationToken, MetaOAuthState, MetaOAuthConnection, SocialAccount, AdAccount, Content, Media, Publication, Comment, Metric, AdCampaign, AdCampaignMetric.
- **Unused code:** `ScheduledContentWorker` (the old database poller), `notification-email.service`, `cancelScheduledPublication`, the recurring analytics and ad-metric schedulers, and the content Zod schemas (used only for Swagger).

## 4. Feature status

| Area | Status | Evidence |
|---|---|---|
| Registration, login, logout | **Complete**, with defects H5, H6, M1 | [C]; browser QA 2026-09-29 |
| Password reset | **Complete in code** | [C]; its test needs a database, NOT RUN |
| Email verification | **Broken** | Email links to `/auth/verify-email`; no such page. Nothing checks `emailVerified` [C] |
| Workspace and tenancy | **Complete** for resources; `/jobs` is not scoped (C6) | [C] |
| Draft create / list / edit | **Complete** | [C]; browser QA |
| Content delete, unschedule, reschedule | **Missing** | No routes [C] |
| Media upload / list / delete | **Complete** | [C]; browser QA |
| Meta OAuth, account selection | **Backend complete, end-to-end broken** (C1, C2) | 19/19 unit tests [V]; UI flow [C] |
| Publish now | **Broken** (C3) | [C] |
| Scheduled publishing | **Partly built, unreliable** (C4, H1–H4) | [C][V] |
| Publication status UI | **Broken** while publishing or failed (C2) | [V] |
| Comments and replies | **Backend mostly built, UI broken** (C2) | [V] |
| Analytics | **Broken** (C2, H7) | [V][C] |
| Ads monitoring | **OAuth built, sync broken** (H8) | [C] |
| Calendar view, timezone choice | **Missing** | [C] |
| In-app notifications, workspace settings, post preview | **Missing** (charter items) | [C] |
| Docker / production deploy | **Broken** (C5) | [V][C] |
| CI | **Broken** (H9) | [V][C] |
| End-to-end tests | **Do not prove behaviour** (H9) | [C] |

## 5. Findings

### Critical

**C1 — OAuth never returns to the app.** `META_OAUTH_REDIRECT_URI` points at the backend (`localhost:5000/.../callback`) in `.env`, `.env.example` and the code default. That endpoint returns JSON, so the user is left looking at raw JSON. The working page, `frontend/app/auth/callback/page.tsx`, is never reached. [C]

**C2 — Frontend and backend disagree on response shapes.**

| Screen | Backend sends | Frontend expects | Result |
|---|---|---|---|
| Accounts, Publish dialog | bare array (`meta-status.controller.ts:16`) | `{ accounts }` (`social-accounts.ts:5`) | Connected accounts never appear; publishing is blocked [V] |
| Comments | `_id`, no `createdTime` | `id`, `createdTime` (`Comments.tsx:142`) | Crash: RangeError [V] |
| Analytics, Insights | `name`, `measuredAt` | `metricType`, `retrievedAt` (`AnalyticsOverview.tsx:66`) | Crash: TypeError [V] |
| Publication status | `publishing`, `error.message` | no `publishing`; `failureReason` (`PublicationStatus.tsx:78`) | Crash while publishing; failure reason hidden [V] |
| Errors | `{ error: { message } }` | `{ message }` (`client.ts:60`) | "Request failed with status 4xx" instead of the real message [C] |

**C3 — "Publish Now" is always rejected.** The dialog sends the current time (`PublishModal.tsx:105`), but the backend requires a time strictly in the future (`content.service.ts:154`). [C]

**C4 — Scheduled posts can be lost.**
- Compose runs Redis with persistence off (`docker-compose.yml:76`), so a Redis restart drops every delayed job.
- Content is saved as `scheduled` *before* the job is queued (`content.service.ts:167-172`). If Redis is down, the request fails but the post stays `scheduled` with no job.
- Nothing recovers from MongoDB: the old poller is no longer started. [C]

**C5 — The production container cannot start.**
- `multer` is a devDependency and the Dockerfile prunes those. [V: manifest; container NOT RUN]
- `RESEND_API_KEY` is required at startup but missing from compose and `.env.docker.example`. [V]
- The health check calls `/api/v1/`, which has no route. [C]
- `NEXT_PUBLIC_API_URL` is fixed at build time but only supplied at run time, and `http://backend:5000` is not reachable from a browser. [C]

**C6 — Job endpoints expose other tenants' data.** Every `/jobs` route checks only that the user is logged in (`jobs.routes.ts:35+`). Any user can list jobs across workspaces, including workspace and content IDs, and can retry another tenant's dead-letter job. `/jobs/workspace` always returns 401 because no workspace is attached. [C]

**C7 — Next.js 15.1.3 has critical remote-code-execution advisories**, including GHSA-9qr9-h5gf-34mp (fixed in 15.1.9) and others needing later 15.5.x releases. npm suggests 15.5.31. Backend: 4 critical and 7 high advisories, including mongoose, zod and resend. Whether each is exploitable here was not assessed. [V: `npm audit`]

### High

**H1 — Tokens expire in about an hour.** The short-lived user token is never exchanged for a long-lived one. Meta material indicates Page tokens derived from a short-lived token last about one hour, so later scheduled posts would fail. Expiry is never recorded either: `expires_at` is read (`meta.service.ts:463`) but not requested. Ad tokens are stored as never expiring (`:713`). [C + sources]

**H2 — Facebook publishing permission is never requested.** `pages_manage_posts` is absent (`meta-connect.controller.ts:7-13`), as are `read_insights` and `instagram_manage_insights`. [C + sources]

**H3 — The documented retry policy cannot work.** All provider 4xx responses, including 408 and 429, become 400 (`facebook.service.ts:49`, `instagram.service.ts:50`), so nothing is retryable [V]. **Fixing only this would risk duplicate posts:** `startPublishing` accepts terminal failures with no `nextAttemptAt` (`PublicationService.ts:127`) [V], and the retry job also rethrows into BullMQ's own retry. These must be fixed together.

**H4 — Publishing outcomes are misreported.**
- If Redis fails after a successful post, the result is `failed` and content never becomes `published`. [V: test 81 without Redis]
- After any platform failure, content stays `scheduled` forever and the user cannot retry.
- A successful retry never updates the content.
- The Instagram container is polled five times with no delay (`instagram.service.ts:182`), so slow processing is a permanent failure. [C]

**H5 — Sessions end after 10 minutes** with no refresh and no handling of 401 in the UI. [C]

**H6 — Expected errors become HTTP 500.** The error handler ignores `error.status` (`error-handler.middleware.ts:64`). Not-found ads and insights errors, oversized uploads and wrong file types all return 500 [V]. First names over 20 characters pass Zod but fail in Mongoose, also a 500 [V].

**H7 — Insights metric names look invalid or retired.** `engagement` and `impressions` for Instagram, `post_engagements` for Facebook. `post_reactions_by_type_total` returns an object, which the normalizer discards. Must be rechecked against Meta's docs before fixing. [C + sources, medium confidence]

**H8 — Ads sync sends the wrong ID.** The UI sends Meta's `act_…` ID (`CampaignsList.tsx:63,124`); the API requires the MongoDB ID. [C]

**H9 — Tests and CI give false confidence.**
- CI has no `RESEND_API_KEY` and its encryption key is 34 bytes, not 32, so the backend cannot start [V]. Playwright waits on port 3003 while `npm run dev` uses 3000 [C].
- E2E helpers post outdated registration fields to the frontend's origin. At least 15 assertions can never fail (`|| true`, `>= 0`) [C].
- "Contract" tests check objects built inside the test, not the controllers. That is why C2 was missed [C].
- The tenant-isolation suite is not in `npm test` and never connects to a database, so it cannot pass as written [V].

**H10 — `npm test` uses the database in `.env`.** The password-reset suite connects to `MONGODB_URI`, creating and deleting its own test users there. [C]

**H11 — Dead-letter capture does nothing.** Listeners are attached before any queue is registered, so they watch none [V]. Under `npm run dev`, `import('../config/redis.js')` probably also fails, because only `.ts` files exist [I].

### Medium

- **M1** Suspended users keep access until their token expires.
- **M2** `Workspace.owner` has no unique index, despite the one-workspace rule.
- **M3** Registration can raise an unhandled rejection if saving the verification token fails (`auth.service.ts:94`).
- **M4** Raw Meta error text can reach the browser when selecting an account.
- **M5** Facebook photo posts store the photo ID rather than the post ID (`facebook.service.ts:109`); comments and insights may target the wrong object. [I]
- **M6** Page, campaign and comment lists read only the first page of results; content lists are unbounded.
- **M7** Rate limits are per process and `trust proxy` is unset, so users behind a proxy share one limit.
- **M8** JWT in `localStorage`; API URLs are logged to the browser console.
- **M9** The logo file is a 17-byte text placeholder (not referenced by any page).

### Repository risk

There is **one commit**, with 51 modified and 68 untracked entries. Most work since 2026-09-29 exists only on this machine. No real `.env` file is tracked in Git.

## 6. Check results

Run in an isolated copy with dummy credentials. No real database, Redis, Meta or email service was contacted.

| Check | Result | Notes |
|---|---|---|
| Backend type check | PASS | |
| Backend unit tests, 18 suites | 119 of 123 PASS | 3 failures need Redis; 1 was a variable missing from my environment, and that suite then passed 19/19 |
| Job-queue tests | NOT RUN | Needs Redis. Project notes record 17 failures without it |
| Password-reset tests | NOT RUN meaningfully | No database: 10 of 10 fail to connect |
| Tenant-isolation tests | FAIL | Suite never opens a connection |
| Frontend type check | PASS | |
| Frontend lint | PASS | |
| Frontend production build | PASS | Next.js 15.1.3, isolated copy. Copying the standalone output raised a symlink error, probably from my linked node_modules; standalone packaging is therefore unverified |
| Playwright | NOT RUN | 350 cases listed (70 tests × 5 browsers); setup is broken |
| Docker images, live Meta calls | NOT RUN | Docker not running; real social actions need approval |

## 7. Meta capability matrix

Read from search summaries of Meta's official site, not full pages. **Recheck each page before implementing.**

| Capability | Requirement | Current state | Confidence |
|---|---|---|---|
| Facebook Page posts | `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`; CREATE_CONTENT task | First permission missing | High |
| Facebook insights | `read_insights`, `pages_read_engagement`; many metrics retired by 2026-06-15 | Permission missing | Medium |
| Instagram publishing | `instagram_content_publish` etc. (project's own research) | Requested | Medium |
| Instagram insights | `impressions` retired for media after 2024-07-02; `views`, `total_interactions` listed | Old names used | Medium |
| Instagram insights permission | `instagram_manage_insights` (project's `API_SPEC.md`) | Missing; not independently confirmed | Low |
| Long-lived tokens | `fb_exchange_token`; user token about 60 days | Not implemented | High |
| App review | Business verification for Advanced Access | Unknown | [U] |

## 8. Owner decisions required

1. Record that REA now governs this existing repository, superseding D-001.
2. Agree how to commit the current uncommitted work as a baseline.
3. OAuth callback: use the existing frontend page (recommended) or have the backend redirect.
4. Provide a dedicated test database; do not run `npm test` against the current one until then.
5. Sessions: refresh token in an HTTP-only cookie (recommended) or a longer access token.
6. Whether unverified email addresses should be restricted.
7. Confirm Ads monitoring stays in V1.
8. Meta app status: mode, business verification, and a test Page and Instagram account.

## 9. Sources (accessed 2026-12-23)

| URL | Supports |
|---|---|
| https://developers.facebook.com/docs/graph-api/reference/page/feed/ | Page publishing permissions |
| https://developers.facebook.com/documentation/facebook-login/guides/access-tokens/get-long-lived | Token exchange |
| https://developers.facebook.com/community/threads/587797631846246/ | One-hour Page tokens (forum, quoting Meta; weaker) |
| https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights | Instagram metrics |
| https://developers.facebook.com/documentation/pages-api/platforminsights/page | Facebook insights permissions |
| https://developers.facebook.com/documentation/pages-api/platforminsights/page/deprecated-metrics | Retired metrics |
| https://github.com/advisories/GHSA-9qr9-h5gf-34mp | Next.js remote code execution |

Competitor research (Planable, Buffer, Hootsuite) was **not done**. It is needed before designing the calendar, not for the repairs.
