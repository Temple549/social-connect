# Data Model

## User
Fields:
- email
- password (select:false)
- firstName
- lastName
- status: active | suspended
- notificationsSeenAt: everything up to this time was shown in the bell

## Session
One login in one browser.
- user -> User
- tokenHash: unique; the browser holds the secret itself
- passwordMark: fingerprint of the password hash; a new password no longer matches it
- isKept: "Keep me signed in"
- endsAt: the latest it can last
- expiresAt: when it ends unless used before; MongoDB removes it then (TTL index)
- index on user: to count and end the logins of one user

## VideoUpload
A video on its way from a browser to Cloudinary.
- workspace, content, user
- publicId: unique; chosen by the server
- fileName, mimeType
- expiresAt: 2 hours; then the file is removed, unless a post uses it
- media: what it became

Media.video holds what was read from a video: duration (seconds), videoCodec, audioCodec, frameRate.

## Workspace
Fields:
- name
- owner -> User
- status: active | suspended
- timeZone: an official name such as Africa/Lagos; absent until chosen

V1 assumes one workspace per user. Consider enforcing unique owner at the database layer when appropriate.

## SocialAccount
Fields:
- workspace -> Workspace
- platform: facebook | instagram
- platformAccountId
- accountName
- accessToken
- tokenExpiresAt
- status: connected | disconnected | expired | error
- dataAccessExpiresAt: when Meta stops sharing data, if reported
- lastCheckedAt: when Meta last confirmed the token
- problemSince: since when it does not work; absent while it does
- nextCheckAt: when Meta is asked again whether it still works
- grantedPermissions: permissions covering this account; absent if saved before R2
- pageTasks: the person's tasks on the Page

Unique compound index:
workspace + platform + platformAccountId

A pending MetaOAuthConnection also has tokenExpiresAt, when the user token ends.
The pending connection itself ends at expiresAt.

## Content
Fields:
- workspace -> Workspace
- createdBy -> User
- caption
- status: draft | scheduled | queued | publishing | published | failed | needs_review (follows from the Publications)
- scheduledAt

Scheduling contract:
- a scheduled Content has one or more explicit target SocialAccounts supplied
	when it is scheduled
- target identity is persisted in the related pending Publication records

Indexes:
- workspace
- workspace + status + scheduledAt

## Media
Fields:
- workspace -> Workspace
- content -> Content
- uploadedBy -> User
- type: image | video
- url
- publicId
- fileName
- mimeType
- size
- width, height: in pixels, as people see the image; absent if unknown or uploaded before R5.1
- instagram: a JPEG copy that fits Instagram (url, publicId, width, height, size), if the user made one

Indexes:
- workspace
- content

## Publication
Fields:
- workspace -> Workspace
- content -> Content
- socialAccount -> SocialAccount
- platform: facebook | instagram
- asReel: Facebook only, the video is sent as a Reel; absent before R5.12, which means no
- status: pending | queued | publishing | published | failed | needs_review
- attempts: number, default 0, maximum 5 per operation
- lastAttemptAt
- nextAttemptAt
- platformPostId
- permalink: Instagram's public link, if known
- platformAccountId: Meta's ID of the account, so old posts work after reconnecting
- nextSyncAt: when comments and insights are read next
- publishedAt
- settledAt: when the present result was reached (published, failed, needs review); absent for results before R5.5
- error.message
- error.code

Added in R2.2: operationId, dueAt, leaseOwner, leaseExpiresAt, submittedAt, submittedText,
providerContainerId, reconcileAttempts. Their purpose is in [PUBLISHING.md](PUBLISHING.md).

Indexes:
- workspace
- content
- workspace + status
- unique workspace + content + platform
- workspace + dueAt (calendar)
- workspace + status + settledAt (notifications)
- workspace + status + publishedAt (home page)
- status + dueAt; status + leaseExpiresAt (recovery)
- platform + platformPostId

## PublicationAttempt
One record per try: workspace, publication, operationId, number, leaseOwner, outcome (running | published |
retry | failed | unknown | abandoned), startedAt, submittedAt, finishedAt, errorCode, httpStatus, providerCode,
platformPostId. Unique: operationId + number. No tokens or text from Meta.

## Comment
Fields:
- workspace -> Workspace
- content -> Content
- publication -> Publication
- socialAccount -> SocialAccount
- platform: facebook | instagram
- platformCommentId
- parentComment -> Comment, optional for replies
- authorPlatformId, authorName
- message
- status: active | deleted
- canReply
- repliedAt
- postedAt: when it was posted on the platform, if reported
- createdAt, updatedAt

Unique compound index:
workspace + platform + platformCommentId

Comments are provider-synchronized records. Provider access tokens, raw
provider payloads, and private author data are never stored. Replies are
separate Comment records linked through parentComment; a reply operation must
verify the parent belongs to the authenticated workspace and the same platform
publication.

## Metric
Fields:
- workspace -> Workspace
- content -> Content
- publication -> Publication
- socialAccount -> SocialAccount
- platform: facebook | instagram
- name, value, period, measuredAt, sourceMetric

Metric values are normalized numeric snapshots. Raw provider responses and
credentials are not stored. Unique identity is workspace + publication + metric
name + measuredAt, which is rounded down to the hour. Names are listed in `POST_METRICS`.

## AdCampaign
Fields:
- workspace -> Workspace
- adAccountId, campaignId, name, status, objective
- startTime, endTime, lastSyncedAt

Unique compound index:
workspace + adAccountId + campaignId

Campaign results are read from Meta for the chosen dates and are not stored. AdAccount
has a `currency` (ISO 4217); its token is removed when it is disconnected. Values are
read-only normalized snapshots; raw Marketing API payloads and access tokens are
not stored.

## Integrity rules

- Media.workspace must match Content.workspace.
- Publication.workspace must match Content.workspace.
- Publication.workspace must match SocialAccount.workspace.
- Publication.platform must match SocialAccount.platform.
