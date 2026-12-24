# Current State

Updated: 2026-12-24

## Current phase
Phase 14 Mobile app - built; device testing pending

## Current task
Continue Phase 13 production hardening; real Meta publishing QA requires connected provider accounts

## Last verified milestone
Live browser QA completed on 2026-09-29. MongoDB connected; frontend and API ran locally. Authentication, content create/edit/reload, media upload/validation/delete, empty states, and responsive navigation were exercised through the browser. Fixed the multipart upload field mismatch, broken Cloudinary thumbnail rendering, fabricated landing-page counts, and missing mobile dashboard navigation. Backend tests (97), backend build, and frontend production build passed. See `LIVE_QA_REPORT_2026-09-29.md`.

## Frontend audit findings
- Framework: Next.js 15.1.3 (App Router)
- TypeScript: 5.7.2 with strict mode
- Styling: Tailwind CSS 3.4.15 with utility-first approach
- State management: React Query 5.62.7 for API state
- UI primitives: Radix UI for accessible components
- API client: Centralized fetch wrapper at lib/api/client.ts
- Auth: Registration, login, logout, and client-side protected dashboard routes implemented
- Routing: App Router with file-based routing
- Environment: NEXT_PUBLIC_API_URL configured for backend at localhost:5000/api/v1
- Current routes: Landing, auth, dashboard, content, accounts, comments, analytics, and ads

## Completed implementation
- Extended Meta OAuth permissions with `ads_read`
- Created AdAccount model for storing ad account credentials separately from SocialAccount
- Added ad-account discovery to Meta OAuth callback
- Implemented ad-account selection and persistence
- Built campaign retrieval service with workspace-scoped security
- Added campaign sync, list, and insights endpoints
- Created tenant-isolation tests for ad accounts and campaigns
- All ad/campaign operations enforce workspace ownership

## Completed media safeguards
- workspace ownership check before Media creation
- upload size limit
- allowed image/video MIME filter
- Cloudinary upload service
- cleanup of Cloudinary asset when MongoDB Media creation fails
- tenant-scoped media listing by Content
- tenant-scoped media deletion from Cloudinary and MongoDB
- media tenant-isolation tests
- magic-byte validation for accepted media types
- verified Meta Facebook Login for Business OAuth contract
- verified Instagram Business or Creator account requirements
- tested Meta OAuth initiation and state ownership
- tested Meta OAuth callback failure and token non-leakage paths
- tested workspace-scoped external account discovery and selection
- tested encrypted SocialAccount persistence and duplicate handling
- tested tenant-scoped local SocialAccount disconnect
- tested replace-on-reconnect token and expiry handling
- tested workspace-scoped connection status and expiry projection
- implemented frontend OAuth flow with Meta account connection
- created social account cards for Facebook and Instagram
- built OAuth callback and account selection pages
- implemented connect and disconnect functionality with proper state management
- added success notifications and error handling
- integrated React Query for data fetching and caching
- verified current Facebook Page and Instagram publishing contracts
- tested tenant-safe, idempotent Publication creation
- tested guarded Publication state transitions and sanitized failures
- tested Facebook caption-only and one-image publishing with video deferral
- tested Instagram JPEG container creation, polling, and publication
- tested independent partial-success publication outcomes
- tested sanitized Publication failure codes and tenant-scoped failed updates
- tested bounded oldest-first due-content querying
- tested non-overlapping scheduled-content worker execution
- tested atomic scheduled-content claims with worker ownership
- tested stale scheduled-content claim recovery
- tested duplicate-worker handling for the same due item
- tested explicit scheduled publication target validation
- tested pending Publication creation during scheduling
- tested scheduled provider execution and successful Content completion
- tested retry-ready Publication selection and bounded attempt increments
- tested transient provider backoff scheduling
- tested terminal handling for non-retryable provider failures
- tested terminal handling for ambiguous provider outcomes without retry
- verified current Meta Ads campaign and Ads Insights API contracts
- added normalized AdCampaign and AdCampaignMetric models
- added bounded workspace-scoped dashboard analytics API
- extended Meta OAuth with `ads_read` permission
- created separate AdAccount model with tenant isolation
- implemented ad-account discovery, selection, and disconnection
- implemented campaign retrieval and sync from Meta Ads API
- implemented workspace-scoped campaign listing and insights retrieval
- added tenant-isolation tests for ad accounts and campaigns

## Next implementation goal
Continue Phase 13 production hardening, including end-to-end automation and deployment configuration. Verify Meta OAuth and publishing with a connected test account before release.

## Decision resolved
Meta ad-account authorization extends the existing Meta OAuth flow with `ads_read`
permission. Ad accounts are stored separately in the AdAccount model rather than
reusing SocialAccount, preserving clear separation between publishing and Ads
credentials while reusing the OAuth flow. Users must reconnect to enable Ads
monitoring.

## Decision resolved
Scheduled publishing uses explicit target SocialAccounts. Scheduling creates
one pending Publication per target, and the worker executes those Publications.
The relevant product, API, data-model, and decision documents now record this
contract.

## Decision resolved
Scheduled Publications retry at most three times. HTTP 408 and 429 failures
retry with one-minute, five-minute, and fifteen-minute delays; validation,
provider rejection, and ambiguous 5xx/malformed outcomes are terminal.
Attempt metadata is stored on Publication and is not exposed as a credential or
raw provider error.

## Live QA limitation
Meta OAuth, actual Facebook/Instagram publishing, and provider-sourced analytics were not exercised because this workspace has no connected social test account. The publish UI correctly blocks when no account is connected. A synthetic QA user/workspace and draft remain in the configured database; the temporary Cloudinary media asset was deleted.

## Known architectural follow-ups
- central application error types
- Zod validation
- one-workspace-per-user database enforcement
- production upload scaling strategy
- extract decryptToken/encryptToken to shared crypto utility

## Mobile app status
Exercised at phone size in Expo's web preview against a local backend with an in-memory
database and simulated Meta and Cloudinary responses. Android and iOS bundles build. Not yet
run on a physical device or simulator, and not yet connected to real Meta accounts.

## Known web app contract mismatches
Found while building the mobile app; not fixed:
- `GET /social-accounts/meta` returns an array, but the web app reads `data.accounts`, so
  connected accounts do not appear and publishing stays blocked.
- "Publish Now" sends the current time, which scheduling rejects as not in the future.
- Campaign sync and filtering send `adAccountId` where the API expects the record `id`.
- `frontend/types/api.ts` differs from API output for publications, comments, and metrics.
