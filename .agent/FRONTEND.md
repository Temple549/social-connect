# Social Connect Frontend Engineering Playbook

This document is the source of truth for frontend work. The frontend agent must inspect the actual repository first and preserve the stack already chosen in code. Do not invent a framework or rewrite an existing frontend without evidence.

## Frontend mission

Build a production-quality, responsive Social Connect application that consumes the backend API and preserves the backend's authentication, workspace, and tenant-isolation contracts.

## First rule: inspect reality

Before changing frontend code:
1. Inspect the frontend directory and package.json.
2. Identify framework, router, styling system, state management, API client, testing setup, and environment conventions.
3. Identify existing screens/components before creating new ones.
4. Reconcile the current UI with PRODUCT.md, API_SPEC.md, and STATE.md.
5. Reuse existing patterns before introducing new abstractions.

If no frontend exists, record the chosen stack in DECISIONS.md before scaffolding it. The target stack may be Next.js + TypeScript + modern css, but the repository is authoritative.

## Frontend architecture

Preferred conceptual layers:

- app/routes/pages: route composition and page-level loading/error boundaries
- components: reusable visual/UI components
- features: domain-oriented modules such as auth, content, media, accounts, comments, analytics, ads
- lib/api: centralized HTTP client and API contracts
- lib/auth: session/token handling and authentication state
- hooks: reusable frontend behavior
- state: only where shared state is genuinely needed
- types: shared frontend API/domain types
- utils: pure helpers

Do not put business rules that belong to the backend into the UI.

## API integration rules

- Use one centralized API client pattern.
- Never duplicate base URLs across components.
- Never hard-code secrets in frontend code.
- Never expose Cloudinary API secret, Meta app secret, JWT secret, or social access tokens.
- Handle 401, 403, 404, validation, network, and provider failures distinctly where useful.
- Preserve backend response contracts unless an explicit API decision is recorded.
- Do not send workspaceId as an authority when the backend derives workspace context from authentication.
- For uploads use multipart/form-data and do not manually set a multipart Content-Type boundary when the browser/client library should set it.

## Authentication UX

Required flows:
- register
- automatic authenticated state after successful registration if backend returns a token
- login
- logout/session clearing
- protected routes
- expired/invalid session behavior

The frontend must not attempt to decode or trust JWT claims as authorization. The backend remains authoritative.

Before changing token storage or session architecture, record a decision. Do not silently introduce refresh-token behavior because V1 is access-token-only.

## Workspace behavior

The UI may display workspace information returned by the API, but it must not treat a browser-supplied workspace ID as an authorization mechanism.

Every workspace-scoped screen should assume the backend enforces tenant isolation.

## Product shell

Unless the existing repository already defines another approved navigation, the authenticated application should conceptually provide:
- dashboard/home
- content
- calendar/scheduling
- connected accounts
- comments
- analytics
- ads monitoring
- settings/profile

Use progressive disclosure. Do not present future platform features as available when their backend is not ready.

## Content UX

Content flows:
- create draft
- list workspace content
- view content detail
- edit caption
- schedule draft
- later publish

Content UI must represent statuses clearly:
- draft
- scheduled
- published

Do not let a generic edit form pretend to publish content simply by changing a status locally.

## Media UX

Media flows:
- upload image/video to a Content item
- show preview before/while uploading when practical
- show upload progress when supported by the API/client
- validate file type and size before upload
- show Cloudinary/server errors safely
- display uploaded media associated with the Content
- support media deletion once backend endpoint exists

Do not expose Cloudinary public API secrets. A Cloudinary public delivery URL is not itself a secret.

## Social account UX

V1:
- Facebook connection
- Instagram connection

The UI should distinguish:
- not connected
- connecting
- connected
- expired/re-authentication required
- disconnected/error

OAuth should be initiated through the backend contract. The frontend should not implement provider client secrets.

## Publishing UX

Publishing is platform-specific.

A Content item may have:
- Facebook publication result
- Instagram publication result

Represent partial success explicitly instead of showing a single all-or-nothing status.

## Comments UX

Show comments by platform. Support replies once backend endpoints are ready.

Provide:
- loading
- empty state
- error state
- reply state
- reply success/failure feedback

## Analytics UX

Desired metrics include likes, comments, reactions, and views, subject to provider availability.

Do not display fabricated metrics. If provider data is unavailable, show a clear unavailable/empty state.

## Ads UX

V1 is monitoring existing campaigns.

Do not expose ad creation/editing UI unless backend/product requirements explicitly add it.

## UI/UX quality rules

Every asynchronous screen should account for:
- initial loading
- empty state
- validation error
- server error
- network failure
- retry where useful
- success feedback

Forms:
- field-level errors
- disabled submit while submitting where appropriate
- preserve user input after recoverable errors
- clear success/error feedback

Responsive behavior:
- desktop-first is acceptable only if mobile remains usable
- no horizontal overflow
- touch-friendly controls on small screens
- navigation collapses appropriately

Accessibility:
- semantic HTML
- labels for inputs
- keyboard navigation
- visible focus states
- accessible dialogs and menus
- meaningful button/link text
- no color-only status communication

## Visual design

Use a consistent design system rather than styling each page independently.

Define and reuse:
- typography scale
- spacing scale
- radii
- buttons
- form controls
- cards
- tables/lists
- badges/status indicators
- modals/drawers
- toast/notification patterns
- empty/loading/error states

Do not introduce a second UI system when an existing one is present.

## Frontend testing

At minimum, verify:
- auth route protection
- register/login happy paths
- invalid credentials
- content CRUD interactions
- tenant-safe API usage
- scheduling UI behavior
- media upload validation
- media upload error handling
- connected-account states
- comments interactions when available

Prefer tests around user behavior and API boundaries rather than implementation details.

## Frontend completion standard

A frontend task is not complete until:
- the page/flow works against the real API contract
- loading/empty/error states exist where applicable
- responsive behavior is checked
- TypeScript passes
- lint/build passes when configured
- relevant tests pass
- no secrets or sensitive provider credentials are exposed
- the task is recorded in STATE.md, TASKS.md, and CHANGELOG.md
