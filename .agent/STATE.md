# Current State

Updated: 2026-12-26

## Current phase
The product is called **Sorowave** since 2026-12-26 (before: Social Connect). The owner will buy sorowave.com; until then nothing uses it.
REA milestone R5: R5.1 (checks and preview), R5.2 (fit an image for Instagram), R5.3 (content
calendar), R5.4 (staying signed in), R5.5 (notifications), R5.6 (image and caption together), R5.8
(dashboard home), R5.9 (settings) and R5.10 (dark mode) are complete. R5.11 (videos) is
complete: the owner published a real video to both accounts on 2026-12-26. R5.12 (Reels on Facebook) is
complete too, on `feat/r5.12-reels`; the owner published a real Reel the same day. R6, the launch, is planned in
rea/R6_PLAN.md. Part 1 (ready for a public server) and part 2 (one version with the mobile app, on GitHub) are
complete. **`main` is the current version; new work starts from it.** Part 3 waits for the owner's approval.
See rea/R5.1_REPORT.md to rea/R5.5_REPORT.md, rea/R5.6_SPEC.md, rea/R5.8_REPORT.md and rea/R5.9_REPORT.md. R0 to R4 are complete.

Emails need a domain verified at Resend by the owner; until then they reach only the Resend account's own address.
The owner's own app runs with the Atlas database `test` and a connected Facebook Page.

Checked with real accounts, 2026-12-23 to 25: connecting a Facebook Page and an Instagram account;
publishing text posts and images to Facebook, one image to Instagram; Cloudinary upload and deletion;
reading Facebook comments, and insights from both.
Used for real by the owner in their own app on 2026-12-25: posts with and without an image, and a reply to a
Facebook comment; database on Atlas. Resend refused a confirmation email (no verified domain).
Never tried live: scheduled times, Instagram replies and comments, ads, the daily account check.

## Correction to earlier status
The 2026-12-23 audit (rea/DISCOVERY_REPORT.md) found that several items recorded
below as complete do not work end to end: connecting accounts, publishing,
comments and analytics in the UI, Docker deployment, and the end-to-end tests.
Everything below this line is history from before that audit.

## Last verified milestone
**End-to-end testing completed on 2026-10-02.** Implemented Playwright E2E test suite with 75+ tests across 6 test files covering authentication (14 tests), dashboard navigation (16 tests), content management (11 tests), social accounts (11 tests), job queue monitoring (10 tests), and error handling (13 tests). Tests run on 5 browser configurations. Created GitHub Actions CI/CD workflow with MongoDB and Redis services. Comprehensive documentation in frontend/E2E_TESTING.md.

Dedicated Meta ads authorization flow verified on 2026-10-06. Background job reliability completed on 2026-10-02. Deployment configuration on 2026-09-30.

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
- ~~Extended Meta OAuth permissions with `ads_read`~~ **Reverted: ads_read removed from social OAuth**
- Created AdAccount model for storing ad account credentials separately from SocialAccount
- Added ad-account discovery to Meta OAuth callback (gracefully fails without ads_read permission)
- Implemented ad-account selection and persistence
- Built campaign retrieval service with workspace-scoped security
- Added campaign sync, list, and insights endpoints
- Created tenant-isolation tests for ad accounts and campaigns
- All ad/campaign operations enforce workspace ownership

## Meta OAuth current state (before R2; the current list is in rea/META_SETUP.md)
- **Social OAuth scopes:** pages_show_list, pages_read_engagement, instagram_basic, instagram_content_publish, instagram_manage_comments
- **Ads permission:** `ads_read` removed from social OAuth (must be requested separately in future)
- **Ad account functionality:** Preserved but not currently accessible without separate ads authorization flow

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
- created separate AdAccount model with tenant isolation
- implemented ad-account discovery, selection, and disconnection (requires separate ads auth)
- implemented campaign retrieval and sync from Meta Ads API
- implemented workspace-scoped campaign listing and insights retrieval
- added tenant-isolation tests for ad accounts and campaigns

## Next implementation goal
Continue Phase 13 production hardening. Before enabling Meta ads monitoring, implement a separate dedicated advertising authorization flow that requests `ads_read` independently from the social publishing OAuth flow.

## Decision resolved
Meta ad-account authorization requires a separate OAuth flow from social publishing.
The initial approach of combining `ads_read` with social permissions was rejected by
Meta. Ad accounts will be stored in the separate AdAccount model. Users must complete
a dedicated advertising authorization flow (to be implemented) to enable Ads monitoring.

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
- Implement separate Meta ads authorization flow with `ads_read` permission
- central application error types
- Zod validation
- one-workspace-per-user database enforcement
- production upload scaling strategy
- extract decryptToken/encryptToken to shared crypto utility
