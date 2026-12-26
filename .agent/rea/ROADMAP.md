# Implementation Roadmap

- Date: 2026-12-23
- Status: **R0 to R4 complete, including R2.2. R5 complete (2026-12-26). R6 parts 1 and 2 complete (2026-12-26). R6 part 3 is NOT approved; it needs owner approval first.**
- Finding IDs refer to [DISCOVERY_REPORT.md](DISCOVERY_REPORT.md).

## Principles

- Repair before adding. The existing architecture stays; no rewrite.
- One small slice at a time through the full REA loop, each with its own feature spec.
- Stop for approval at the end of every milestone.
- Every fix starts with a test that fails for the right reason.
- No real social post, comment or message without explicit approval for that exact action.

## Order

```text
R0 Baseline → R1 Contracts → R2 Meta connection → R3 Publishing → R4 Engagement
                                                        ↓
                                          R5 Missing V1 features → R6 Release
```

R3 depends on R2 (valid tokens and permissions). R4 depends on R3 (published posts).

## R0 — Safe baseline (Gate B)

| Task | Fixes |
|---|---|
| Commit existing work in reviewable groups; ignore `.tmp-check/`, `$null` and test output | Repository risk |
| Add `CLAUDE.md`, adapt the REA documents, record the superseding decision | Instruction conflicts |
| Require a separate test database and refuse to run against any other | H10 |
| Upgrade Next.js and vulnerable backend packages | C7 |
| Scope `/jobs` to the workspace; remove or restrict system-wide routes | C6 |
| Repair CI: environment values, port, unit tests, lint, type check | H9 |
| Repair the tenant-isolation suite and add it to `npm test` | H9 |

**Exit:** a clean checkout installs and passes CI; user A cannot see user B's jobs.

## R1 — One API contract (Gate C)

| Task | Fixes |
|---|---|
| Return explicit DTOs for accounts, publications, comments and metrics; match frontend types | C2 |
| One error format, with correct 4xx codes for service, upload and validation errors | C2, H6 |
| Replace the self-checking contract tests with tests of the real routes | H9 |
| Session renewal and 401 handling | H5 |
| Email verification page; safe background sending | Email verification, M3 |
| Unique workspace owner (check existing data for duplicates first); suspended-user check | M1, M2 |

**Exit:** every dashboard page renders real API responses, including empty and error states.

**Carried over:** session renewal and the suspended-user check are done in R5.4. The email verification page and safe background sending came with R2.2. Not started: unique workspace owner. The owner approved R1 as the API contract only, so it needs its own decision.

## R2 — Meta connection (Gate D)

| Task | Fixes |
|---|---|
| Recheck permissions and token rules on Meta's own pages | H1, H2 |
| Send the OAuth callback to the frontend page | C1 |
| Exchange for long-lived tokens; record real expiry; prompt to reconnect | H1 |
| Request publishing and insights permissions; show capability per account | H2 |
| Sanitize Meta errors; read all pages of results | M4, M6 |

**Exit:** with mocked Meta responses, a user connects from the UI and sees the account. A real connection is a separate, approved check.

**Result:** met, including a real connection. See [R2_REPORT.md](R2_REPORT.md).

**Owner action:** register the redirect URL in the Meta app; provide a test Page and Instagram account.

## R2.2 — Publishing reliability (Gate F)

Added by the owner on 2026-12-23. It covered C3, C4, C5, H3, H4, M5 and most of R3. See [R2.2_REPORT.md](R2.2_REPORT.md).

## R3 — Reliable publishing (Gates E, F)

**Built in R2.2 and R3.** See [R3_REPORT.md](R3_REPORT.md). Confirmed live with one Facebook text post, and one image on Facebook and Instagram.

| Task | Fixes |
|---|---|
| A real "publish now" path | C3 |
| Recovery from MongoDB for any due post without a job; Redis persistence | C4 |
| Retry classification, terminal failures and job retries, **changed together** | H3 |
| Keep a successful post successful if follow-up jobs fail | H4 |
| Failed and partly failed states, with user retry | H4 |
| Timed Instagram polling; correct Facebook post ID | H4, M5 |
| Working dead-letter capture | H11 |
| Unschedule, reschedule and delete content | Missing features |

**Exit:** tests cover Redis loss, worker restart, 429 then success, an ambiguous outcome that is never reposted, and one platform failing.

## R4 — Comments, analytics, ads (Gate G)

| Task | Fixes |
|---|---|
| Verified metric names; missing data shown as unavailable, not zero | H7 |
| Recurring insights collection that stops on disconnect | Unused schedulers |
| Comment authors, pagination, reply flow | C2, M6 |
| Correct ad-account ID; ad token expiry | H8, H1 |

**Exit:** each displayed number maps to a documented Meta field.

**Result:** met. Facebook reading and Instagram insights confirmed live; replies, Instagram comments and ads only simulated. See [R4_REPORT.md](R4_REPORT.md).

## R5 — Missing V1 features

Each needs an approved spec first; the calendar also needs the reference-product research.

1. Content calendar with explicit timezone and daylight-saving handling: **done**, see [R5.3_REPORT.md](R5.3_REPORT.md)
2. Per-platform validation and preview before scheduling — **done**, see [R5.1_REPORT.md](R5.1_REPORT.md)
3. In-app notifications for published, failed and expiring connections: **done**, see [R5.5_REPORT.md](R5.5_REPORT.md). Emails were put off by the owner
4. Workspace and profile settings: **done**, see [R5.9_REPORT.md](R5.9_REPORT.md). Changing the email address needs a verified domain first
5. A dashboard home showing real activity: **done**, see [R5.8_REPORT.md](R5.8_REPORT.md)
6. Fit an image for Instagram (added by the owner, 2026-12-24): **done**, see [R5.2_REPORT.md](R5.2_REPORT.md)
7. Staying signed in (carried over from R1): **done**, see [R5.4_REPORT.md](R5.4_REPORT.md)
8. Image and caption on one page (added by the owner, 2026-12-25): **done**, with any picture the browser can open, see [R5.6_SPEC.md](R5.6_SPEC.md)
9. Dark and light mode (added by the owner, 2026-12-25): **done**, see [R5.10_SPEC.md](R5.10_SPEC.md)
10. Videos (added by the owner, 2026-12-25): **done**, confirmed with real accounts, see [R5.11_REPORT.md](R5.11_REPORT.md)
11. Reels on Facebook (added by the owner, 2026-12-26): **done**, confirmed with a real Page, see [R5.12_REPORT.md](R5.12_REPORT.md)

Out of scope: other networks, team roles, direct messages, AI content, billing, ad creation. Videos: see items 10 and 11.

## R6 — Hardening and release (Gate H)

**Planned in [R6_PLAN.md](R6_PLAN.md), in six parts. Parts 1 and 2 are done, see [R6.1_REPORT.md](R6.1_REPORT.md) and [R6.2_REPORT.md](R6.2_REPORT.md). Every other part needs the owner's approval.**

| Task | Fixes |
|---|---|
| Working Docker images, configuration and health checks | C5 |
| Shared rate limits, proxy handling; app and API on one main domain with https (R5.4) | M7 |
| Rewritten end-to-end tests for the core journey | H9 |
| Accessibility and responsive review; real logo | M9, open tasks |
| Monitoring, backup and restore, runbooks, Meta app review, account and data deletion | Gate H |

**Exit:** owner approves production deployment.

## Recommended first step

Approve **R0 only**. It protects unsaved work, closes the cross-tenant exposure and makes later test results trustworthy.
