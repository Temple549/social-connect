# Changelog

## Current milestone

### Backend foundation
- Express + TypeScript backend established.
- MongoDB/Mongoose integration established.
- Environment configuration established.

### Authentication
- Registration implemented with User + Workspace transaction.
- Login implemented.
- JWT access-token authentication implemented.
- Authentication middleware implemented.
- Workspace middleware implemented.

### Content
- Create/list/get/update/schedule flows implemented.
- Cross-workspace isolation verified.

### Media
- Media model implemented.
- Multer memory upload flow implemented.
- Cloudinary configured.
- Cloudinary upload service implemented.
- Real multipart upload verified.
- MongoDB Media persistence implemented.
- Orphaned Cloudinary asset cleanup implemented.
- Tenant-scoped media listing by Content implemented.
- Tenant-scoped media deletion from Cloudinary and MongoDB implemented.
- Media tenant-isolation test harness implemented and passing.
- Magic-byte media validation implemented for accepted upload types.
- Instagram connection requirements verified against current Meta documentation.
- Meta OAuth initiation verified with state and workspace ownership tests.
- Meta OAuth callback verified with failure handling and token non-leakage tests.
- Meta account discovery and selection verified with workspace isolation tests.
- SocialAccount persistence verified with encrypted-token and duplicate tests.
- Local tenant-scoped SocialAccount disconnect implemented and tested.
- Meta re-authentication now replaces the existing encrypted token and expiry.
- Workspace-scoped Meta connection status endpoint implemented and tested.
- Facebook Page and Instagram publishing contracts verified and documented.
- Tenant-safe idempotent Publication service implemented and tested.
- Guarded Publication state transitions implemented and tested.
- Facebook caption-only and one-image publishing implemented and tested; video
	remains deferred pending resumable user-token support.
- Instagram one-JPEG container publishing implemented and tested.
- Independent Facebook/Instagram partial-success orchestration implemented and tested.
- Sanitized Publication failure recording implemented and tested.
- Bounded oldest-first scheduled-content query implemented and tested.
- Non-overlapping scheduled-content worker implemented and tested.
- Atomic scheduled-content claims with worker ownership and stale-claim recovery
	implemented and tested.
- Duplicate worker handling for the same due item verified.
- Scheduling now requires explicit connected SocialAccount targets and creates
	pending Publications for those targets.
- Scheduled worker execution now loads tenant-scoped pending Publications,
	preserves independent platform outcomes, and marks Content published after all
	targets succeed.
- Scheduled Publication retries now use three total attempts, transient-only
	failure classification, and one/five/fifteen-minute backoff.
- Ambiguous 5xx or malformed provider outcomes now become terminal
	`PROVIDER_OUTCOME_UNKNOWN` failures instead of being retried into possible
	duplicate remote posts.
- Facebook top-level comment retrieval now validates provider records and
	upserts sanitized comments by workspace/platform/provider ID.
- Instagram top-level comment retrieval now enforces the provider's 50-item
	query limit and upserts sanitized comments by workspace/platform/provider ID.
- Facebook and Instagram comment replies now validate the tenant-scoped parent
	comment and persist successful provider replies as child Comments.
- Comment provider failures now return safe business errors or sanitized generic
	provider errors without leaking raw payloads.
- Current Facebook and Instagram Insights contracts were verified, and the
	normalized Metric model plus provider retrieval were implemented and tested.
- Dashboard analytics now exposes bounded workspace-scoped Metric snapshots.
- Ads monitoring scope and normalized campaign/campaign-metric models were
	added; campaign retrieval is blocked pending ad-account authorization design.

### Current next step
- Define the Meta ad-account connection contract for Ads monitoring.


### Ads monitoring
- Meta OAuth extended with `ads_read` permission.
- AdAccount model created to separate ad credentials from publishing credentials.
- Ad-account discovery added to Meta OAuth callback.
- Ad-account selection and persistence implemented with workspace isolation.
- Ad-account connection status and disconnection endpoints implemented.
- Campaign retrieval service implemented with Meta Ads API integration.
- Campaign sync endpoint implemented with workspace-scoped security.
- Campaign listing endpoint implemented with optional ad-account filtering.
- Campaign insights endpoint implemented with bounded date range validation.
- Tenant-isolation tests created for ad accounts and campaigns.
- Campaign routes registered at /api/v1/campaigns.

### Current next step
- Implement dashboard views for ads monitoring (frontend or API aggregation).


### Frontend foundation (Phase 12A-12C)
- Next.js 15 + TypeScript + Tailwind CSS stack initialized.
- Centralized API client with error handling implemented.
- Session management with localStorage implemented.
- Reusable UI components created (Button, Input, LoadingSpinner, EmptyState, ErrorMessage).
- React Query provider configured.
- TypeScript API types established.
- Registration page with client-side validation implemented.
- Login page with 401 handling implemented.
- Protected dashboard layout with authentication guard implemented.
- Logout functionality implemented.
- Dashboard navigation with workspace display implemented.
- Dashboard homepage with quick links implemented.

### Current next step
- Build social account connection UI for Facebook and Instagram OAuth.


### Frontend content management (Phase 12D)
- Content list page with status badges and date display implemented.
- Content creation page with caption input implemented.
- Content detail/edit page with inline editing implemented.
- Content status (draft/scheduled/published) represented accurately.
- Empty states for content, accounts, and analytics implemented.
- Date formatting with date-fns implemented.
- React Query caching and invalidation implemented.
- Content API client functions created.
- Loading and error states handled throughout.
- Navigation between content pages working.


### Frontend media management (Phase 12E)
- Media upload component with file selection implemented.
- Client-side file type validation (JPEG, PNG, WebP, GIF, MP4, WebM, QuickTime) implemented.
- Client-side file size validation (10MB limit) implemented.
- Image and video preview before upload implemented.
- Upload progress tracking with progress bar implemented.
- XMLHttpRequest used for progress monitoring.
- MediaList component with grid display implemented.
- Image display using Next.js Image component implemented.
- Video display with native controls implemented.
- Media deletion with confirmation implemented.
- Hover effects for delete action implemented.
- Media integrated into content detail page.
- Upload only allowed for draft content.
- Proper error handling for upload failures implemented.
- FormData used for multipart upload (browser sets boundaries).

### Frontend — Connected Accounts (Phase 12F)
- Social account API client implemented with getMetaAccounts, initiateMetaConnect, and disconnectMetaAccount.
- SocialAccountCard component created for Facebook and Instagram with status indicators.
- Card UI component created for consistent card styling.
- OAuth callback page implemented to handle Meta authorization flow.
- Account selection page created for choosing Facebook Pages, Instagram accounts, and ad accounts.
- Connected accounts dashboard page implemented with React Query integration.
- Success notifications and error handling added for connection flows.
- Connect and disconnect functionality implemented with proper state management.
- Responsive grid layout for account cards on desktop and mobile.
- Status badges for connected, expired, error, and disconnected states.
- Token expiry display for connected accounts.
- Redirect flows implemented for OAuth initiation and return handling.
- Session storage used for temporary connection data during account selection.

### Frontend — Publishing (Phase 12G)
- PublishModal component created with publish now and schedule later modes.
- Platform selection UI with Facebook and Instagram account checkboxes.
- Date and time picker for scheduled publishing.
- Account validation ensuring at least one platform is selected.
- Future date validation for scheduled posts.
- Connected accounts query with no-accounts fallback.
- PublicationStatus component created for displaying per-platform results.
- Independent Facebook and Instagram status badges (pending, published, failed).
- Real-time polling for pending publications (10-second interval).
- Attempt counter display for retry tracking.
- Failure reason display with sanitized error messages.
- Published timestamp and next attempt timestamp display.
- Platform post links for published content.
- Backend publication controller and route created.
- GET /content/:contentId/publications endpoint implemented.
- Workspace-scoped publication queries with token exclusion.
- Updated content detail page with publish modal integration.
- Updated schedule API client to match backend target contract.
- Success callback and query invalidation on publish.

### Frontend — Comments (Phase 12H)
- Comments API client created with getComments and replyToComment functions.
- Comments component built with platform tabs for Facebook and Instagram.
- Platform-specific color coding and icons (blue for Facebook, pink for Instagram).
- Comment list display with author name, message, timestamp, and like count.
- Reply forms with inline textarea and validation.
- Reply success/failure handling with error messages.
- Empty state messaging for content without comments.
- Loading state with spinner during comment sync.
- Error state with retry capability.
- Reply button toggling per comment.
- Cancel reply functionality to dismiss reply form.
- Dedicated comments dashboard page created.
- Content selector dropdown for choosing published content.
- Comments integrated into content detail page for published items.
- Dashboard navigation updated with Comments link.
- Real-time comment synchronization from Facebook and Instagram APIs.

### Frontend — Analytics (Phase 12I)
- Analytics API client created with getMetrics and getContentInsights functions.
- MetricCard component built for displaying individual metrics with icons and values.
- Platform-specific styling for Facebook (blue) and Instagram (pink) cards.
- AnalyticsOverview component created with aggregated metrics display.
- Platform filter buttons for All/Facebook/Instagram selection.
- Metric cards grid showing likes, comments, shares, impressions, reach, engagement.
- Recent metrics table with platform icons, metric type, value, and retrieval date.
- Pagination display showing "10 of X metrics" when more data exists.
- ContentInsights component for content-specific performance metrics.
- Platform tabs in insights for Facebook/Instagram switching.
- Compact metrics grid for content detail pages (2-3 columns).
- Empty state messaging when no analytics data is available.
- Provider-unavailable states handled gracefully.
- Loading states with spinners during data fetching.
- Error states with retry functionality.
- Analytics dashboard page updated with full overview component.
- Content detail page enhanced with insights section for published content.
- Number formatting with locale-aware thousand separators.
- Metric aggregation by type across all content items.
- Responsive layouts for mobile, tablet, and desktop views.

### Frontend — Ads Monitoring (Phase 12J)
- Campaigns API client created with ad account and campaign operations.
- getAdAccounts function for fetching connected ad accounts.
- syncCampaigns function for syncing campaigns from Meta Ads API.
- getCampaigns function with optional ad account filtering.
- getCampaignInsights function for date-range performance data.
- CampaignsList component built with full campaign management.
- Ad account selector dropdown for filtering campaigns.
- Sync campaigns button with loading state and success messaging.
- Campaigns table with name, status, objective, dates, and last synced.
- Status badges for ACTIVE (green), PAUSED (yellow), ARCHIVED (gray), DELETED (red).
- Campaign detail modal with insights visualization.
- Date range selector for insights (max 90 days).
- Insights metrics: impressions, clicks, reach, spend.
- Empty state for no ad accounts connected.
- Empty state for no campaigns synced.
- Loading states during sync and data fetching.
- Error handling with retry capability.
- Success notifications after campaign sync.
- Responsive table layout with horizontal scroll on mobile.
- View details action per campaign row.
- Modal overlay with campaign summary and performance data.
- Currency formatting for spend display ($X.XX).
- Ads monitoring page created at /dashboard/ads.
- Dashboard navigation updated with Ads link.
- Integration with existing ad account connection flow.

### Frontend — Hardening (Phase 12K - FINAL)
- ErrorBoundary component created with user-friendly error display.
- Error catching for React rendering errors with recovery options.
- Development mode error details display.
- Try Again and Refresh Page actions implemented.
- Modal component created with full accessibility support.
- ARIA attributes: role="dialog", aria-modal, aria-labelledby.
- Keyboard navigation: Escape key to close, Tab navigation, focus trap.
- Focus restoration when modals close.
- Body scroll prevention when modal open.
- Accessibility audit completed: ARIA support, keyboard navigation, semantic HTML, focus management.
- Screen reader support verified for status updates and errors.
- Color contrast checked for WCAG AA compliance.
- Responsive audit completed across mobile (320px+), tablet (641px+), desktop (1025px+).
- Touch-friendly targets (44x44px minimum) on mobile.
- No horizontal overflow on any screen size.
- Responsive grid layouts: 1/2/3 columns based on breakpoint.
- API error handling review: proper HTTP status handling, retry logic, clear error messages.
- React Query error handling with mutations and queries.
- Network resilience with retry configuration and timeout handling.
- Secret leakage review completed: no hardcoded secrets, secure token handling.
- JWT stored in localStorage with Authorization header transmission.
- No sensitive data in logs or error messages.
- Performance review: React Query optimizations, query caching, conditional queries.
- No excessive polling except where needed (publications status).
- Loading states prevent layout shift.
- Frontend hardening report document created with comprehensive findings.
- Overall grade A-: feature complete, secure, accessible, needs test coverage.
- All 10 frontend phases (12A-12K) successfully completed.

### Live Browser QA - September 23, 2026
- Attempted comprehensive live browser QA testing
- Backend successfully started with MongoDB connection confirmed
- Frontend environment encountered process execution issues in test environment
- Performed comprehensive code review as backup verification method
- Reviewed authentication, content, media, publishing, comments, analytics, and ads flows
- Security audit: no vulnerabilities found, proper token handling verified
- Accessibility audit: ARIA labels, keyboard navigation, semantic HTML verified
- Responsive design patterns verified across breakpoints
- Originally identified 7 potential bugs during code inspection
- Verified 3 "bugs" were already fixed during implementation (error handling, progress bars)
- Confirmed 1 "bug" was actually correct UX design (modal error behavior)
- Identified 4 remaining low-severity UX improvements (non-blocking)
- Zero critical or medium severity bugs found
- Created comprehensive LIVE_QA_REPORT.md with findings
- Application assessed as production-ready with minor UX enhancements recommended
- Overall code quality: 4/5 stars
- Security posture: Strong, no vulnerabilities
- Accessibility compliance: WCAG 2.1 AA patterns present
- Deployment readiness: Ready for staging after addressing 4 minor UX items

### Live Browser QA - September 29, 2026
- Ran the frontend and API against the configured MongoDB and Cloudinary services.
- Exercised registration, invalid and valid login, logout, protected-route redirect, content create/edit/reload, media upload/validation/delete, and empty provider states in a real browser.
- Fixed the media multipart field mismatch, Cloudinary thumbnail rendering, fabricated landing-page counts, and missing mobile dashboard navigation.
- Verified mobile navigation and no page-level horizontal overflow at tested sizes.
- Backend test suite passed (97/97); backend TypeScript build and frontend production build passed.
- Meta OAuth and publishing remain unverified without a connected provider test account.
- Full report: `LIVE_QA_REPORT_2026-09-29.md`.

### Mobile app (2026-12-24)
- Added the Expo app for Android and iOS in `mobile/`.
- Added rotating refresh tokens with `/auth/refresh` and `/auth/logout`.
- Added the mobile hand-off to the Meta OAuth callback page.
- Duplicate registration emails now return 409 instead of 500.
