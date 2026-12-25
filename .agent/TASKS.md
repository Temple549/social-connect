# Master Task Queue

> **Current queue: [rea/ROADMAP.md](rea/ROADMAP.md).** R0, R1, R2 and R2.2 are done; R3, R4,
> R5.1 to R5.6 and R5.8 are done; the other R5 items wait for approval. The phases below are history. Several [done] items were found not to work end to
> end; see rea/DISCOVERY_REPORT.md.

Legend:
- [done] verified complete
- [next] current priority
- [todo] not started
- [blocked] needs a human decision or external dependency

## Phase 1 — Foundation

[done] Backend project setup
[done] Environment configuration
[done] Express server
[done] MongoDB Atlas connection

## Phase 2 — Data models

[done] User model
[done] Workspace model
[done] SocialAccount model
[done] Content model
[done] Media model
[done] Publication model
[done] Index review

## Phase 3 — Authentication and tenant context

[done] Registration
[done] User + Workspace transaction
[done] Login
[done] JWT creation
[done] JWT verification middleware
[done] Workspace middleware

## Phase 4 — Content

[done] Create draft
[done] List content
[done] Get one content item
[done] Update caption
[done] Schedule draft
[done] Verify cross-workspace isolation

## Phase 5 — Media

[done] Media service relationship check
[done] Media controller metadata prototype
[done] Multer upload middleware
[done] Cloudinary configuration
[done] Cloudinary upload service
[done] Real multipart upload
[done] MongoDB Media persistence
[done] Cloudinary orphan cleanup
[done] List media for content
[done] Delete media from Cloudinary + MongoDB
[done] Verify media isolation tests
[done] Decide stronger file-content validation strategy

## Phase 6 — Social account connections

[done] Define Facebook OAuth requirements from current Meta docs
[done] Define Instagram connection requirements from current Meta docs
[done] Provider OAuth initiation
[done] OAuth callback
[done] External account discovery/selection
[done] Persist SocialAccount
[done] Disconnect
[done] Expiry/re-auth handling
[done] Connection status endpoint(s)

## Phase 7 — Publishing

[done] Define provider publishing permissions/endpoints
[done] Publication service
[done] Publication state transitions
[done] Facebook publishing
[done] Instagram publishing
[done] Partial-success handling
[done] Failure recording

## Phase 8 — Scheduling worker

[done] Scheduled-content query strategy
[done] Worker/job runner
[done] Due-content locking/idempotency
[done] Provider publication execution
[done] Retry strategy
[done] Duplicate-publication prevention — ambiguous provider outcomes are terminal until provider recovery/idempotency support exists

## Phase 9 — Comments

[done] Define comment data contract
[done] Retrieve Facebook comments
[done] Retrieve Instagram comments
[done] Reply to comments
[done] Comment error handling

## Phase 10 — Insights

[done] Verify current provider insight APIs
[done] Metrics data model
[done] Retrieve metrics
[done] Normalize platform metrics
[done] Dashboard analytics API

## Phase 11 — Ads monitoring

[done] Define monitoring scope
[done] Verify provider APIs/permissions
[done] Campaign metrics model
[done] Campaign retrieval
[done] Dashboard views — backend endpoints complete

## Phase 12 — Frontend

[done] Confirm frontend stack from repository
[done] Establish foundation (API client, types, UI primitives, providers)
[done] Auth screens (register, login, logout, protected routes)
[done] Content dashboard (list, create, edit, status display)
[done] Workspace onboarding through registration
[done] Create/edit content
[done] Media upload UI
[done] Scheduling UI with no-account guard
[done] Connected accounts UI
[done] Publishing UI
[done] Comments UI
[done] Analytics UI
[done] Ads monitoring UI
[done] Loading/empty/error states
[done] Responsive navigation and layout smoke checks

## Phase 13 — Production hardening

[done] Security audit (2026-09-29; see SECURITY_AUDIT.md)
[done] Rate limiting (custom in-memory implementation)
[done] HTTP security headers
[done] Centralized error model
[done] Zod validation layer
[done] Observability/logging
[done] API documentation
[done] Deployment configuration
[done] Background job reliability improvements
[done] End-to-end tests

See [frontend/E2E_TESTING.md](../frontend/E2E_TESTING.md) for complete documentation.
[todo] API documentation
[todo] Background job reliability improvements
[todo] Deployment configuration
[todo] Production environment validation
[todo] End-to-end tests


## PHASE 13 — PUBLIC LANDING PAGE

[done] Audit current frontend and existing design system
[done] Establish Social Connect landing-page visual direction
[done] Build navigation/header
[done] Build hero + real product visual
[done] Build product/problem narrative
[done] Build feature sections
[done] Build workflow section
[done] Build analytics/campaign section
[done] Build final CTA
[done] Build footer
[next] Responsive refinement
[todo] Accessibility audit
[done] Browser QA (2026-09-29; see LIVE_QA_REPORT_2026-09-29.md)
[todo] Visual polish pass
[done] Final production build (2026-09-29)
[done] Responsive refinement


SECURITY / HARDENING / SCALE

[done] Full repository security audit (2026-09-29)
[done] Authentication security audit (JWT algorithm, rate limiting, password security)
[done] Authorization / tenant-isolation audit (15 regression tests created)
[done] API security audit (CORS, security headers, error sanitization)
[done] Input-validation audit (ObjectId, enum, date validation verified)
[done] Upload / Cloudinary security audit (magic bytes, size limits, secret exposure)
[done] Meta OAuth security audit (CSRF protection, token encryption)
[done] Database security audit (indexes optimized, no N+1 queries)
[done] Frontend security audit (XSS protection, safe rendering)
[done] Dependency audit (recent versions, no obvious vulnerabilities)
[done] Secret/configuration audit (.env gitignored, no exposure)
[done] Performance/scalability audit (indexes, query patterns)
[done] Fix discovered issues (2 CRITICAL, 4 HIGH, 2 MEDIUM - all fixed)
[done] Regression testing (tenant isolation test suite created)
[done] Production build verification (TypeScript verified)
[done] Security audit report (SECURITY_AUDIT.md created)
[todo] Live browser security QA (requires running database)