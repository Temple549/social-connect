# Frontend Phase Execution Plan

Use this document when STATE.md says the current phase is Frontend.

## Phase 12A — Frontend audit

1. Identify framework and version.
2. Identify router/app structure.
3. Identify styling system.
4. Identify state management.
5. Identify API client.
6. Identify auth/session implementation.
7. Identify existing page/component structure.
8. Run the frontend locally if possible.
9. Identify existing frontend routes and gaps against UI_SPEC.md.
10. Record factual findings in STATE.md before implementation.

Acceptance:
- agent can explain the actual frontend architecture from repository evidence
- no duplicate scaffolding is created

## Phase 12B — Foundation

1. Establish or refine application shell.
2. Establish design tokens/component primitives.
3. Establish centralized API client.
4. Establish frontend error/loading patterns.
5. Establish auth/session context.
6. Establish protected-route behavior.

Acceptance:
- authenticated and unauthenticated navigation behaves correctly
- common UI patterns are reusable

## Phase 12C — Authentication and onboarding

1. Registration page.
2. Login page.
3. Logout.
4. Authenticated routing.
5. Workspace onboarding/display.
6. Invalid credential handling.
7. Suspended account handling.

Acceptance:
- real backend authentication works end to end

## Phase 12D — Content

1. Content dashboard/list.
2. Create content.
3. Content detail.
4. Edit caption.
5. Schedule content.
6. Scheduling status display.
7. Loading/empty/error states.

Acceptance:
- all current content endpoints are consumed by UI
- no client-controlled workspace authorization

## Phase 12E — Media

1. Content media preview.
2. Upload UI.
3. Client-side media validation.
4. Upload state/progress.
5. Success preview.
6. Server error handling.
7. Media deletion once backend endpoint is available.

Acceptance:
- real image/video uploads work against backend
- failed uploads leave useful feedback

## Phase 12F — Connected accounts

1. Facebook account card.
2. Instagram account card.
3. OAuth initiation.
4. OAuth return handling.
5. Connected/expired/error states.
6. Disconnect.

Acceptance:
- provider connection states are truthful
- no secrets are exposed

## Phase 12G — Publishing

1. Platform selection.
2. Publish action.
3. Publishing state.
4. Per-platform result.
5. Partial success presentation.
6. Failure/retry UX.

Acceptance:
- Facebook and Instagram outcomes are represented independently

## Phase 12H — Comments

1. Platform tabs.
2. Comment list.
3. Reply form.
4. Reply success/failure.
5. Empty/loading/error states.

## Phase 12I — Analytics

1. Metric cards.
2. Charts/tables where real data exists.
3. Date/filter controls only when supported.
4. Provider-unavailable states.

## Phase 12J — Ads monitoring

1. Campaign list.
2. Campaign detail/summary.
3. Filtering/search only if supported.
4. Empty/error/loading states.

## Phase 12K — Frontend hardening

1. Accessibility audit.
2. Responsive audit.
3. Error-boundary review.
4. API error handling review.
5. Secret leakage review.
6. Performance review.
7. Tests.
8. Production build.
