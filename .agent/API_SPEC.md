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

## Signing in
Signing in and registering answer with an access token (`expiresIn` seconds, 10 minutes) and set the login
cookie `sc_session`: `HttpOnly`, `SameSite=Strict`, only for `/api/v1/auth`, and `Secure` in production.
`POST /auth/renew` exchanges the cookie for a new access token: 401 means that the login has ended, 403 that
the account or workspace is suspended. Anything else says nothing about the login, so clients must not sign
the user out. `POST /auth/logout` ends the login on the server.

`GET /auth/account` returns the user, `emailVerified` and `otherLogins`; `PATCH` changes the name.
`POST /auth/change-password` needs the current password. A wrong one is 400 with `fields.currentPassword`, never 401;
5 in 15 minutes give 429. It ends all other logins and unused reset links, and sends this browser a new cookie.
`POST /auth/sign-out-others` does the same without a new password. These are below `/auth` because only those
addresses receive the cookie. `POST /auth/resend-verification` is 502 if the email was not accepted.

Every protected route checks the access token before anything else. So a request refused with 401 has done
nothing, and clients may repeat it with a new token. A test holds every route to this order.

## Publishing rules
`PATCH /content/:id/schedule` takes `scheduledAt` (`"now"` or a future time) and one
target per platform. `"now"` uses the server's clock. The time is required so that
leaving it out can never publish.
Targets are required, must belong to the authenticated workspace, and may
contain at most one account per supported platform. Scheduling creates one
Publication per target; the worker later executes them.

A post that does not fit a chosen platform is refused with 400 and
`data.issues: [{ platform, code, severity, message }]`; nothing is scheduled. `stop` must be
fixed, `warning` need not be. The rules are `checkPost` in the contract.

`PUT /content/:contentId/media/:mediaId/instagram` adds or replaces a JPEG copy of an image, made
in the browser; `DELETE` removes it. Instagram is sent the copy, Facebook the original. The
server measures the file itself and answers 400 if it does not fit.

`PATCH /content/:id/time` moves a waiting post and keeps its accounts. `expectedAt` is the time the
user was looking at. It answers 409, and changes nothing, unless the post still waits for exactly that
time and no part of it has started. So a page left open cannot revive a cancelled post, which
`/schedule` would do because it also accepts drafts.

`GET /calendar?from=&to=` lists the posts due in at most 45 days, at most 500. `complete` is false if
some are missing. A post holds only the publications that are due in the range.

Captions and media can be changed only while a post is a draft or failed; otherwise 409.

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

## Reels
`targets[].asReel: true` in `PATCH /content/:id/schedule` sends the video to Facebook as a Reel. Only Facebook accepts
it; on Instagram every video is a Reel. Without it a normal video is sent, also when the last attempt was a Reel.
Moving a post keeps the choice. Publications say `asReel`.

## Videos
A video does not pass through this server. `POST /content/:id/media/video` (name, type, size) answers with an address at
Cloudinary and signed form fields for exactly one new file. The browser sends the file there, in parts, and then calls
`POST /content/:id/media/video/:uploadId/done`. The server asks Cloudinary what arrived, reads size, length and formats
from the file itself, and adds it to the post. That call may be repeated: it answers the same and adds nothing twice.
400 means the file is unusable and was removed, 502 that Cloudinary did not answer and asking again can succeed.

## Dashboard
`GET /dashboard` is what the home page shows, from stored data only: up to 5 waiting posts, the 5 latest published
posts with Meta's newest numbers, the 4 newest comments without an answer from us, and 3 drafts. A number that Meta
did not report is left out, never sent as zero. `moreComments` says that there are more; they are not counted.
`hasPosts` is false until the first post is created.

## Notifications
`GET /notifications` is read from the posts and accounts themselves; there is no stored list. `needsYou` holds
problems for as long as they exist, `published` the posts of the last 30 days. `POST /notifications/seen` takes the
time of the newest line that was *shown*, so what arrives meanwhile stays new. It never goes back.

## Workspace
`GET` and `PATCH /workspace` read and set `name` and `timeZone`; what is not sent stays. `timeZone` is an official name such as `Africa/Lagos`; fixed
offsets are refused. It is `null` until chosen. The API itself always uses UTC. Clients show and read
clock times with `contracts/time-zone.ts`, which also finds times that a clock change skips or repeats.

## Comments
The first page is read from Meta and stored; later pages come from MongoDB. Each comment
carries its `replies`. `message` is empty for a sticker or photo; `authorName` and
`postedAt` are `null` when Meta does not share them. A comment missing from a complete
read is marked deleted. At most 10 pages are read from Meta (1,000 Facebook or 500
Instagram comments).

Replying answers 502 when Meta did not confirm the reply. It may be public, so clients must
ask the user to look before trying again.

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

Metric names, their sources and Meta's limits: [R4_SPEC.md](rea/R4_SPEC.md).

Dashboard analytics route:
- GET /analytics/summary?platform=facebook|instagram: newest reading of every post, added up per platform
- GET /analytics/metrics?platform=facebook|instagram&contentId=<content-id>

This route reads only stored Metric snapshots for the authenticated workspace,
limits results to a bounded server-side batch, and never accepts a client
workspace override.
 
## Ads monitoring

V1 is read-only. Campaign retrieval and metrics require an explicitly connected
Meta ad account in the authenticated workspace and the `ads_read` permission.

Campaign requests take our `AdAccount.id`, not Meta's `act_...` ID. `spend` is in
`currency`; both are `null` when Meta does not report them. An account whose access ended
answers 409.
