# Architecture / Product Decisions

## Accepted

### JWT access-token-only for the web app in V1
The web app uses access tokens only. Refresh tokens for browsers are deferred until a
later security hardening phase. The mobile app uses refresh tokens (see below).

### Workspace is the tenant boundary
All tenant resources are scoped to the authenticated workspace.

### One workspace per user in V1
The user owns one workspace. Membership/roles can evolve later.

### Content and Publication are separate
One Content can produce multiple platform Publications with independent outcomes.

### Cloudinary stores actual media
MongoDB stores Media metadata and Cloudinary references.

### Upload validation uses magic bytes in V1
V1 validates uploaded buffers against the declared MIME type using file signatures
before sending them to Cloudinary. The accepted media categories remain the
existing JPEG, PNG, WebP, GIF, MP4, WebM, and QuickTime types. Codec/container
probing is deferred because it would add deployment dependencies.

### Facebook + Instagram are V1 platforms
Other social platforms are future work.

### Meta connection uses Facebook Login for Business
The V1 connection flow uses the server-side authorization-code flow to discover
Facebook Pages and Page-backed Instagram Business or Creator accounts. Scope
requests remain capability-specific; Facebook publishing permissions are not
assumed during connection and must be verified in the publishing phase.

### Ordinary disconnect is local only
Disconnecting a SocialAccount removes that workspace's local account record and
encrypted Page access token. It does not call Meta's user-wide permission revoke
endpoint, so disconnecting one account cannot unexpectedly affect other linked
accounts.

### Re-authentication replaces the existing account token
Reconnecting the same provider account in the same workspace upserts the existing
SocialAccount identity, replacing its encrypted Page access token and expiry and
restoring `connected` status. This supports re-authentication without requiring
an intervening disconnect.

### Publishing uses provider-specific workflows
Facebook publishing and Instagram publishing remain separate provider workflows.
Facebook posts use the Page feed/media endpoints, while Instagram uses container
creation, status polling, and media publication. Publication records remain
independent per platform.

### Facebook V1 publishing defers video
Facebook V1 supports caption-only Page posts and one-image Page posts. Video is
deferred because Meta's resumable upload flow requires a retained user access
token that is not part of the current SocialAccount credential model.

### Shared content with platform-specific publication records
Do not create separate Content objects for Facebook and Instagram by default.

### Server derives tenant identity
The frontend must not be trusted to choose the workspace used for authorization.

### Scheduled publishing uses explicit targets
Scheduling requires explicit Facebook and/or Instagram SocialAccount targets in
the schedule request. The server verifies each target belongs to the
authenticated workspace and creates one pending Publication per target before
the scheduled worker executes it. The system does not publish to all currently
connected accounts because that would make a scheduled action change behavior
when accounts are connected later; it also does not infer targets from a
client-supplied platform alone.

### Scheduled publication retry policy
Scheduled Publications receive at most three total provider attempts. Only
transient provider responses represented by HTTP 408 or 429 statuses are
retried, using delays of one minute, five minutes, and fifteen minutes. Provider
validation/rejection failures are terminal. A 5xx response or malformed provider
response has an unknown remote outcome and is recorded as
`PROVIDER_OUTCOME_UNKNOWN` without retrying, because the current provider
adapters do not have a supported idempotency key or post-recovery lookup.
Attempt metadata and retry timing remain server-side.

### Comments are synchronized child records
Comments are stored as tenant-scoped records linked to Content, Publication,
and SocialAccount. The provider comment ID is unique within a workspace and
platform, allowing repeated synchronization to upsert rather than duplicate
records. Replies are separate Comment records linked by parentComment. Only
sanitized public author fields and message text are stored; raw provider
payloads and credentials are excluded.

### Insights use normalized metric snapshots
Insights are retrieved only for tenant-owned published Publications and stored
as normalized numeric Metric snapshots. Provider metric names are selected from
explicit allowlists because Meta requires named metrics and deprecates some
Page metrics by Graph API version. Missing provider data is omitted rather than
represented as fabricated zero values; raw responses and credentials are not
stored.

### Ads monitoring is read-only and ad-account scoped
V1 Ads monitoring reads existing Meta campaigns and bounded performance
snapshots only. It does not create or mutate campaigns. Ad data is scoped by
workspace and explicit ad-account identity; it cannot be inferred from a Page
or Instagram SocialAccount because Marketing API access requires an ad-account
authorization contract and `ads_read` permission.

### Meta ad-account authorization extends existing Meta OAuth
The existing Meta OAuth flow is extended to include `ads_read` permission and
ad-account discovery. Ad accounts are stored in a separate AdAccount model
rather than reusing SocialAccount, because ad accounts have different permission
scope, identity contract, and lifecycle from Page/Instagram publishing accounts.
This preserves clear separation between publishing credentials and Ads monitoring
credentials while reusing the OAuth authorization flow. Migration of existing
Meta connections to request ads_read is deferred; users must reconnect to enable
Ads monitoring.

### Frontend stack: Next.js 15 + TypeScript + Tailwind CSS
The frontend is built with Next.js 15 (App Router), TypeScript, and Tailwind CSS
for styling. This stack provides server-side rendering, type safety, modern React
patterns, and utility-first CSS. React Query handles API state management and
caching. Radix UI provides accessible component primitives.

### Mobile app: Expo and React Native
The Android and iOS app lives in `mobile/` and is built with Expo, sharing the existing
backend API. A native app was chosen over wrapping the website because camera, photo
library, secure storage, and platform navigation are core to posting from a phone. Its
response types follow the backend's actual output rather than `frontend/types/api.ts`,
which has drifted from it.

### Mobile sessions use rotating refresh tokens
Clients that send `client: "mobile"` when registering or logging in also receive an opaque
refresh token, valid for 60 days and replaced on every use. Only its SHA-256 hash is
stored. Reusing a replaced token after a 60-second grace period revokes the whole sign-in;
the grace period covers a phone that lost the response. Tokens live in the iOS Keychain or
Android Keystore-backed storage.

### Mobile Meta connection returns through the web callback
Meta redirects to the registered web `/auth/callback` page. When the signed OAuth state
carries `client: "mobile"`, that page forwards the code and state to
`socialconnect://auth/callback`. Another app intercepting the link cannot attach accounts,
because selection requires the session of the user who started the flow.

### Mobile composer is limited to one photo
Facebook publishing accepts at most one image and Instagram exactly one JPEG, so the mobile
composer offers one photo and converts it to JPEG. Video follows when publishing supports it.

### Push notifications are deferred to a later mobile version
They need new backend work (device registration and delivery).
