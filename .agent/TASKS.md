# Master Task Queue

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

[todo] Centralized error model
[todo] Zod validation layer
[todo] Rate limiting
[todo] Observability/logging
[todo] Security audit
[todo] API documentation
[todo] Background job reliability
[todo] Database migration/index review
[todo] Deployment configuration
[todo] Production environment validation
[todo] End-to-end tests


## PHASE 13 — PUBLIC LANDING PAGE

[done] Audit current frontend and existing design system
[todo] Establish Social Connect landing-page visual direction
[todo] Build navigation/header
[todo] Build hero + real product visual
[todo] Build product/problem narrative
[todo] Build feature sections
[todo] Build workflow section
[todo] Build analytics/campaign section
[todo] Build final CTA
[todo] Build footer
[todo] Responsive refinement
[todo] Accessibility audit
[done] Browser QA (2026-09-29; see LIVE_QA_REPORT_2026-09-29.md)
[todo] Visual polish pass
[done] Final production build (2026-09-29)

## Phase 14 — Mobile app
- [x] Expo app foundation, theme (light and dark), and navigation
- [x] Registration, login, renewable sessions, and logout
- [x] Home, content list, calendar, composer, and publish sheet
- [x] Inbox, insights, ads, and profile
- [x] Mobile Meta connection hand-off
- [ ] Test on physical Android and iOS devices
- [ ] Verify Meta connection from an installed build
- [ ] Account deletion in the app (required by both app stores)
- [ ] Push notifications
