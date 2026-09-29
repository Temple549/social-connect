# Product Specification

## Authentication
- register with email/password and workspace name
- login with email/password
- issue JWT access token
- suspended users cannot authenticate normally

## Workspace
- creator becomes Owner
- V1 assumes one workspace per user

## Content
- create draft
- list workspace content
- retrieve one content item
- edit caption
- schedule a draft for a future time

Content statuses:
- draft
- scheduled
- published

Do not allow generic updates to arbitrarily change publication state.

## Media
- upload image/video to Cloudinary
- persist Media metadata in MongoDB
- attach media only to Content in the authenticated workspace
- support media deletion and retrieval

## Social accounts
- connect Facebook and Instagram via provider OAuth
- store connection metadata securely
- handle expiry, revocation, disconnect, and errors

## Publishing
- one Content may have multiple Publications
- one Publication represents one platform outcome
- Facebook and Instagram outcomes are independent
- scheduling requires explicit Facebook and/or Instagram target accounts
- scheduling creates the pending Publication records that the worker will execute
- transient scheduled-publication failures retry up to three total attempts with
	bounded delays; validation, provider rejection, and ambiguous provider
	outcomes do not retry

## Comments
- view comments by platform
- reply to comments
- comments are synchronized per published Content and platform
- replies are represented as child comments and remain tenant-scoped

## Performance
Desired metrics include likes, comments, reactions, and views, subject to actual provider API availability and permissions.
Metrics are synchronized for published platform Publications and normalized into
workspace-scoped records; unsupported or unavailable provider metrics are not
fabricated as zero values.

## Ads
V1 should monitor existing ad campaigns. Full ad creation/management is not assumed unless explicitly added later.
Ads monitoring is read-only and limited to Meta campaigns explicitly connected
to the authenticated workspace. Campaign metadata and bounded date-range
performance snapshots are stored; campaign creation, editing, deletion, and
audience management are out of scope.
