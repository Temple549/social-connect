# API Specification

**The contract is code:** `backend/src/contracts/`. It lists every endpoint with its
request, response, access level and status. Browse it at `/api-docs`. This file
keeps only the reasoning and provider research that code cannot express.
How to change the contract: `backend/src/config/API_README.md`.

Base path: `/api/v1`. Shared rules:
- Success is `{ data }`, or `{ data, pagination }` for lists that can grow.
- Errors are `{ error: { code, message, data? } }`. Raw provider text is never returned.
- Dates are ISO 8601 UTC strings; missing values are `null`.
- `id` is our ID. Meta's IDs have other names and are not accepted in its place.

## Publishing rules
`PATCH /content/:id/schedule` takes `scheduledAt` (`"now"` or a future time) and one
target per platform. `"now"` uses the server's clock. The time is required so that
leaving it out can never publish.
Targets are required, must belong to the authenticated workspace, and may
contain at most one account per supported platform. Scheduling creates one
Publication per target; the worker later executes them.

The same endpoint moves a scheduled post and retries a failed one. It answers 409 for a
platform that is already published, being published, or in review. A platform left out
stops waiting; one that failed keeps its result.

`POST /publications/:id/resolve` takes `published` or `not_published`, only while the
status is `needs_review`. `POST /content/:id/unschedule` cancels what was not sent and
returns the post; 409 if nothing is left to cancel. `DELETE /content/:id` answers 409 if the post is or may be public:
it never deletes anything on Facebook or Instagram.

`publication.error` can be set while a retry or check is pending; `status` says whether it is
final. States, retries and error codes: [PUBLISHING.md](PUBLISHING.md).

`GET /health` is outside `/api/v1` and has its own format: `{ status, mongodb, redis }`.
It answers 503 without MongoDB, and 200 with `degraded` without Redis.

## Comments
Comments are fetched live on each request and stored as they are read. Replies are
authorized through the workspace and the parent comment. `postedAt` is the platform's
time; `authorName` is `null` when Meta does not share it.

Facebook retrieval uses the published Page post's `/comments` edge with a Page
access token. Current provider requirements include the permissions needed to
view the parent Page post and, where required for comment IDs, the Page
`MODERATE` task. The initial implementation retrieves top-level comments only;
reply synchronization is a later task.

Instagram retrieval uses the published IG Media `/comments` edge with the
Facebook Login for Business Page access token. Current provider requirements
include `instagram_basic`, `instagram_manage_comments`, and
`pages_read_engagement`; the provider returns at most 50 comments per query and
the initial implementation retrieves top-level comments only.

Replies use provider-specific edges: Facebook posts to
`/<facebook-comment-id>/comments`, while Instagram posts to
`/<instagram-comment-id>/replies`. A successful reply is persisted as a child
Comment. The parent must be active, replyable, and belong to the authenticated
workspace; provider errors are sanitized by the application error boundary.

## Meta social account connection
The V1 connection flow uses Facebook Login for Business for Facebook Pages and
Page-backed Instagram professional accounts.

Routes:
- GET /social-accounts/meta/connect
- GET /social-accounts/meta/callback: Facebook returns here; redirects to the frontend
- POST /social-accounts/meta/callback: the signed-in user who started finishes the connection
- POST /social-accounts/meta/:accountId/verify: asks Meta whether the account still works
- POST /social-accounts/meta/select
- GET /social-accounts/meta
- DELETE /social-accounts/meta/:accountId

Disconnect is local to the authenticated workspace: it removes the selected
SocialAccount and its stored encrypted Page access token. It does not revoke
the user-wide Meta app authorization or affect other connected accounts.

OAuth requirements verified 2026-09-22 against current Meta documentation:
- Authorization URL: `https://www.facebook.com/{api-version}/dialog/oauth`.
- Required authorization parameters: `client_id`, exact registered
	`redirect_uri`, single-use CSRF `state`, and `response_type=code`.
- The authorization code is exchanged server-to-server at
	`https://graph.facebook.com/{api-version}/oauth/access_token` using the app
	secret. The app secret and provider tokens never reach the browser.
- Page discovery uses the authenticated user token with the user `accounts`
	edge and requests Page identity, tasks, Page access token, and the connected
	Instagram professional account relationship.
- Instagram discovery is limited to Business and Creator accounts; consumer
	Instagram accounts are not supported by this flow.
- The current Graph API version is `v26.0`; keep it configurable and verify it
	again before provider implementation changes.
- Connection state is stored server-side, bound to authenticated user and
	workspace, expires after 10 minutes, and may be consumed only once.

The connection requests the ten permissions listed in rea/META_SETUP.md, and
`rerequest=true` asks again for declined ones. Calls made while connecting carry
`appsecret_proof` without `appsecret_time`.

Official references:
- https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow/
- https://developers.facebook.com/docs/graph-api/reference/user/accounts/
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/content-publishing
- https://developers.facebook.com/docs/instagram-platform/comment-moderation

## Publishing provider contract
Publishing uses the connected SocialAccount's encrypted Page access token on the
server. Tokens are never sent to the client or stored in Publication records.

Facebook Pages, verified 2026-09-22:
- Text/link posts: `POST https://graph.facebook.com/{api-version}/{page-id}/feed`.
- Required capability: the Page user must have `CREATE_CONTENT` (or `MANAGE`)
	and the app must have the current Page publishing permissions, including
	`pages_manage_posts`, `pages_show_list`, and the applicable Page engagement
	permission. Video publishing additionally requires `publish_video`.
- Successful responses provide a Page post ID. Photo and video publishing use
	the documented Page photo/video endpoints and must be handled as distinct
	provider operations.

Instagram professional accounts, verified 2026-09-22:
- Create a container: `POST https://graph.facebook.com/{api-version}/{ig-id}/media`.
- Check asynchronous container status:
	`GET https://graph.facebook.com/{api-version}/{container-id}?fields=status_code`.
- Publish the container:
	`POST https://graph.facebook.com/{api-version}/{ig-id}/media_publish` with
	`creation_id`.
- Facebook Login for Business uses a Page access token, `instagram_basic`,
	`instagram_content_publish`, and `pages_read_engagement`; the Page user must
	have `MANAGE` or `CREATE_CONTENT` on the linked Page.
- Instagram fetches hosted media URLs, so the URL must be publicly reachable.
	Image publishing is JPEG-only with an 8 MB maximum and aspect-ratio limits.
	Video/Reels publishing has separate container, codec, size, and duration
	constraints and must not be treated as generic image upload.
- Containers expire after 24 hours; publishing is limited to 100 API-published
	posts per rolling 24 hours.

Publication implementation must preserve independent Facebook and Instagram
outcomes and record provider IDs, status, timestamps, and sanitized errors.

Retries, error codes and unclear outcomes: [PUBLISHING.md](PUBLISHING.md).

Official publishing references:
- https://developers.facebook.com/docs/pages-api/posts/
- https://developers.facebook.com/docs/pages-api/getting-started/
- https://developers.facebook.com/docs/graph-api/reference/page/feed/
- https://developers.facebook.com/docs/instagram-platform/content-publishing
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media
- https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media_publish

V1 Facebook publishing scope is caption-only or one image. Video publishing is
deferred until Meta resumable upload support and retained user-token handling
are designed and implemented.

## Middleware contract
Protected resource routes normally use:
authenticate → requireWorkspace → controller/service

## Background jobs

All routes require authentication.

Limited to the authenticated workspace. A job from another workspace gets the
same response as a job that does not exist:
- GET /jobs/workspace
- GET /jobs/workspace/rate-limits
- GET /jobs/queues/:queueName/jobs?status=&limit=
- GET /jobs/queues/:queueName/jobs/:jobId
- GET /jobs/dead-letter
- GET /jobs/dead-letter/jobs?start=&end=
- POST /jobs/dead-letter/:jobId/retry

System-wide, limited to user IDs in `OPERATOR_USER_IDS` (403 otherwise; nobody
by default):
- GET /jobs/health
- GET /jobs/metrics
- GET /jobs/queues
- GET /jobs/queues/:queueName

Workspace lists examine at most the newest 1,000 jobs in a queue state.

## Insights
Only metrics Meta returns are stored; missing ones are left out, never sent as zero.
Each reading is a running total for its post, so clients must use the newest reading
per post and metric rather than adding readings together.

Current provider contract verified 2026-09-22:
- Facebook uses the Page/Page-post `/insights` edge with explicit metric names.
	Page data has provider retention and date-window limits, and deprecated
	metrics must not be requested.
- Instagram uses `/<IG_MEDIA_ID>/insights` with Facebook Login for Business
	permissions `instagram_manage_insights` and `pages_read_engagement`.
	Media metrics include engagement, impressions, and reach where available.

Dashboard analytics route:
- GET /analytics/metrics?platform=facebook|instagram&contentId=<content-id>

This route reads only stored Metric snapshots for the authenticated workspace,
limits results to a bounded server-side batch, and never accepts a client
workspace override.
 
## Ads monitoring

V1 is read-only. Campaign retrieval and metrics require an explicitly connected
Meta ad account in the authenticated workspace and the `ads_read` permission.

Campaign requests take our `AdAccount.id`, not Meta's `act_...` ID.
