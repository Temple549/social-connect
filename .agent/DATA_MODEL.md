# Data Model

## User
Fields:
- email
- password (select:false)
- firstName
- lastName
- status: active | suspended

## Workspace
Fields:
- name
- owner -> User
- status: active | suspended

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

Indexes:
- workspace
- content

## Publication
Fields:
- workspace -> Workspace
- content -> Content
- socialAccount -> SocialAccount
- platform: facebook | instagram
- status: pending | queued | publishing | published | failed | needs_review
- attempts: number, default 0, maximum 5 per operation
- lastAttemptAt
- nextAttemptAt
- platformPostId
- permalink: Instagram's public link, if known
- publishedAt
- error.message
- error.code

Added in R2.2: operationId, dueAt, leaseOwner, leaseExpiresAt, submittedAt, submittedText,
providerContainerId, reconcileAttempts. Their purpose is in [PUBLISHING.md](PUBLISHING.md).

Indexes:
- workspace
- content
- workspace + status
- unique workspace + content + platform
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
name + measuredAt.

## AdCampaign
Fields:
- workspace -> Workspace
- adAccountId, campaignId, name, status, objective
- startTime, endTime, lastSyncedAt

Unique compound index:
workspace + adAccountId + campaignId

## AdCampaignMetric
Fields:
- workspace -> Workspace
- campaign -> AdCampaign
- adAccountId, campaignId
- dateStart, dateStop
- impressions, clicks, spend, reach
- source

Unique identity is workspace + campaign + dateStart + dateStop. Values are
read-only normalized snapshots; raw Marketing API payloads and access tokens are
not stored.

## Integrity rules

- Media.workspace must match Content.workspace.
- Publication.workspace must match Content.workspace.
- Publication.workspace must match SocialAccount.workspace.
- Publication.platform must match SocialAccount.platform.
