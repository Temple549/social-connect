<!-- Copied from the REA Agent Kit on 2026-12-23. The kit assumes a fresh rebuild; here it governs this existing repository. See "REA governs this repository" in ../DECISIONS.md for what differs. -->

# REA Development Loop

## Mission

Build Social Connect as a reliable, secure, maintainable product through evidence-led reverse engineering and controlled implementation. The agent is an engineering assistant, not the product owner. It must not silently expand scope or make externally visible changes.

## Loop contract

Every feature or technical change must pass through these stages:

1. **Orient** — read repository instructions, decision log, current phase, Git status, and relevant code.
2. **Investigate** — use REA tools and primary sources to understand user-visible behavior, data flow, API constraints, dependencies, and edge cases.
3. **Evidence report** — record what is verified, observed, inferred, assumed, and unknown. Cite URLs and dates.
4. **Specify** — define user story, scope, non-goals, data model changes, API/UI behavior, security implications, failure states, acceptance criteria, and test plan.
5. **Risk review** — identify destructive operations, external side effects, privacy/security risks, platform constraints, and rollback strategy.
6. **Approval gate** — request owner approval for phase changes, material architecture changes, credentials, paid services, real social actions, and destructive operations.
7. **Implement** — make the smallest coherent change; follow approved architecture; do not add unrelated features.
8. **Verify** — run formatting, lint, type checks, unit/integration/e2e tests relevant to the change; inspect logs and diff.
9. **Compare** — compare implementation against the specification and publicly observable reference behavior without copying proprietary assets/code.
10. **Correct** — fix discovered gaps and repeat verification. Do not hide failed tests.
11. **Document** — update architecture/API docs, decisions, and operational notes.
12. **Report** — provide changed files, checks/results, residual risks, and recommended next task.

## REA research method

When reverse-engineering a reference application:
- Identify the exact user journey and the starting state.
- Record screens, navigation, visible controls, validation, loading/empty/error states, and state transitions.
- Identify likely entities and relationships, but label inferred backend structure as inference.
- Observe network/API behavior only where lawful and authorized; do not bypass authentication, rate limits, access controls, or anti-abuse systems.
- Do not attempt to extract source code, secrets, private customer data, or proprietary design assets.
- Use public documentation and official API docs to verify technical feasibility.
- Build a feature comparison matrix and distinguish product behavior from API capability.
- Do not claim knowledge of a competitor's internal architecture based only on its UI.

## Reference products

Use these as workflow references, not implementation templates:
- Planable: content planning, calendar, collaboration patterns, comments and approval concepts.
- Buffer: channel publishing workflows, queues, scheduling and analytics concepts.
- Hootsuite: broad social management workflow reference.

V1 remains owner-only and Facebook + Instagram only. Competitor features outside this boundary are research context, not permission to implement them.

## Phase plan and gates

### Phase 0 — Discovery and feasibility (NO PRODUCT CODE)
Deliver:
- Product requirements and user journeys.
- Competitor/reference workflow matrix.
- Current official Meta capability/permission matrix for Facebook Pages and Instagram professional accounts.
- API, account eligibility, app review, rate-limit, media, comment and insights constraints.
- Threat model and privacy/data-retention considerations.
- Architecture proposal and repository structure.
- Data model proposal and API boundary proposal.
- Deployment/cost assumptions for MongoDB, Redis/queue, Cloudinary, hosting and email.
- Risk register, open questions, and staged roadmap.
- ADRs for major choices.

Exit: owner reviews and approves the Phase 0 report and architecture before implementation.

### Phase 1 — Repository foundation
Create repository structure, package management, strict TypeScript, environment validation, logging, health checks, CI, lint/format/typecheck/test scripts, and documentation skeleton. No social publishing yet.

### Phase 2 — Identity and workspace
Implement registration, authentication, sessions, logout, password reset, owner workspace creation, and backend authorization. Prove cross-workspace isolation.

### Phase 3 — Meta connection foundation
Implement OAuth state lifecycle, callback handling, token encryption, account discovery/selection, account status, safe reauthorization and disconnect. Verify exact Meta permissions and account eligibility.

### Phase 4 — Media and content drafts
Implement secure upload lifecycle, Cloudinary integration, cleanup, draft CRUD, platform-aware content validation, and preview states.

### Phase 5 — Calendar and durable scheduling
Implement schedule management, timezone/DST handling, persistent jobs, cancellation/rescheduling, job observability, idempotency and restart recovery.

### Phase 6 — Publishing
Implement provider publishing adapters only for verified supported post types. Use mocked provider tests first. Real-account smoke tests require explicit owner approval and a controlled test account.

### Phase 7 — Engagement and analytics
Research and implement only verified comments/engagement and insights capabilities. Make unsupported metrics/features explicit in the UI.

### Phase 8 — Hardening and release
Security review, accessibility, performance, dependency review, backup/restore, operational runbooks, monitoring, deployment, and release checklist.

## Mandatory per-feature specification

Each feature specification must include:
- Problem and intended user outcome.
- In-scope and out-of-scope behavior.
- User journey and state transitions.
- API contracts and authorization rules.
- Data model and indexes.
- External dependencies and verified provider capabilities.
- Loading, empty, validation, error, retry, and recovery states.
- Acceptance criteria written as observable outcomes.
- Unit, integration, security, and end-to-end tests.
- Logging/metrics and privacy considerations.
- Rollback or recovery plan.

## End-of-task response format

Use `templates/IMPLEMENTATION_REPORT.md`. State clearly:
- `PASS`, `FAIL`, or `NOT RUN` for every check.
- What changed and why.
- What was not tested.
- Remaining risks.
- Whether owner approval is needed before the next action.

Never continue into the next phase merely because the current phase appears easy.
