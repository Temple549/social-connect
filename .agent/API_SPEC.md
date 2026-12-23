# API Specification

Base path during development: `/api/v1`

## Auth
POST /auth/register
POST /auth/login

## Content
POST /content
GET /content
GET /content/:id
PATCH /content/:id
PATCH /content/:id/schedule

Schedule body:
```json
{
	"scheduledAt": "2026-09-23T12:00:00.000Z",
	"targets": [
		{ "platform": "facebook", "socialAccountId": "<workspace account id>" },
		{ "platform": "instagram", "socialAccountId": "<workspace account id>" }
	]
}
```

Targets are required, must belong to the authenticated workspace, and may
contain at most one account per supported platform. Scheduling creates one
pending Publication per target; the worker later executes those Publications.

## Media
POST /content/:id/media
GET /content/:id/media
DELETE /content/:contentId/media/:mediaId

## Comments
Planned routes:
- GET /content/:id/comments?platform=facebook|instagram
- POST /content/:id/comments/:commentId/replies

Comment responses expose the local comment ID, platform, provider comment ID,
content/publication relationship, sanitized author display fields, message,
status, reply capability, parent comment ID, and timestamps. They never expose
provider access tokens or raw provider payloads. Reply requests contain a
message and are authorized through the authenticated workspace and the parent
comment's publication/platform.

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
- GET /social-accounts/meta/callback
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

Capability permissions are requested only when their feature is implemented:
- Instagram publishing: `instagram_basic`, `instagram_content_publish`, and
	`pages_read_engagement`.
- Instagram comment moderation: `instagram_basic`, `instagram_manage_comments`,
	and `pages_read_engagement`.
- Facebook Page publishing permissions are deferred to the publishing task and
	must be verified separately before being added to the connection scope.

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

Scheduled publication retry policy:
- attempts are limited to three total provider attempts
- HTTP 408 and 429 provider failures are retryable
- retry delays are one minute, five minutes, and fifteen minutes
- provider validation/rejection failures and ambiguous 5xx outcomes are
	terminal and are not retried
- retry metadata remains server-side; provider credentials and raw errors are
	never exposed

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

## Error contract
The project is moving toward centralized application errors. Until standardized, preserve clear HTTP status behavior and do not leak sensitive provider details.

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
Planned route:
- GET /content/:id/insights?platform=facebook|instagram

The response contains normalized metric name, numeric value, period, measured
timestamp, and platform. Only metrics returned by the provider are persisted;
unsupported or unavailable metrics are omitted.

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

### Ad account connection

**POST /api/v1/auth/meta/select-ad-account**
Select and persist an ad account from the pending Meta OAuth connection.

Request:
```json
{
  "connectionId": "string",
  "adAccountId": "string"
}
```

Response (201):
```json
{
  "message": "Ad account connected successfully.",
  "adAccount": {
    "id": "string",
    "adAccountId": "string",
    "accountName": "string",
    "platform": "meta",
    "status": "connected",
    "tokenExpiresAt": "date|null",
    "createdAt": "date",
    "updatedAt": "date"
  }
}
```

**GET /api/v1/auth/ad-accounts**
List all ad account connections for the workspace.

Response (200):
```json
{
  "adAccounts": [
    {
      "id": "string",
      "platform": "meta",
      "adAccountId": "string",
      "accountName": "string",
      "tokenExpiresAt": "date|null",
      "status": "connected|disconnected|expired|error",
      "createdAt": "date",
      "updatedAt": "date"
    }
  ]
}
```

**DELETE /api/v1/auth/ad-accounts/:id**
Disconnect an ad account from the workspace.

Response (200):
```json
{
  "message": "Ad account disconnected successfully."
}
```

### Campaign operations

**POST /api/v1/campaigns/sync**
Sync campaigns from Meta for a specific ad account.

Request:
```json
{
  "adAccountId": "string"
}
```

Response (200):
```json
{
  "message": "Successfully synced N campaign(s).",
  "syncedCount": 5
}
```

**GET /api/v1/campaigns**
List campaigns for the workspace. Optional query param `adAccountId` to filter by ad account.

Response (200):
```json
{
  "campaigns": [
    {
      "id": "string",
      "campaignId": "string",
      "name": "string",
      "status": "string",
      "objective": "string|undefined",
      "startTime": "date|undefined",
      "endTime": "date|undefined",
      "lastSyncedAt": "date|undefined"
    }
  ]
}
```

**GET /api/v1/campaigns/:id/insights**
Get insights for a specific campaign. Query params: `dateStart` and `dateStop` (ISO date strings, max 90-day range).

Response (200):
```json
{
  "insights": {
    "campaignId": "string",
    "dateStart": "date",
    "dateStop": "date",
    "impressions": "number|undefined",
    "clicks": "number|undefined",
    "spend": "number|undefined",
    "reach": "number|undefined"
  }
}
```

