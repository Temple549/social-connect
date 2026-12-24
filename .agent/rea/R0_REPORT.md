# Implementation Report — R0 Safe Baseline

- Date: 2026-12-23
- Branch: `chore/r0-safe-baseline` (not pushed; `main` untouched)
- Status: **PASS for R0 scope. Waiting for owner approval before R1.**
- Specification: [R0_SPEC.md](R0_SPEC.md) · State before: [R0_BASELINE.md](R0_BASELINE.md)

## Changes and evidence

| # | Change | Commit | Evidence |
|---|---|---|---|
| 0 | Audit committed alone; existing work then committed unmodified in five commits | `3ea50d9`, `03beaa1`–`1638bc3`, `03608f3` | Secret scan clean before each group |
| 1 | Tests ignore `.env` and refuse non-local or non-`_test` databases | `f74dbae` | A remote URI is refused; no real secret present in the test process |
| 2 | Job endpoints limited to the caller's workspace; system metrics need an operator | `0c584b3` | 7 of 8 new tests failed before the fix, including a cross-tenant retry; all pass after |
| 3a | Next.js 15.1.3 → 15.5.31 | `075edc1` | Type check, lint, build pass |
| 3b | In-range backend security updates | `55aeacf` | 172 of 172 tests pass |
| 3c | Mongoose 8 → 9 (owner approved) | `9fd385d` | 172 of 172 tests pass; no critical advisories left |
| 4, 5 | Tenant-isolation suite runs; `npm test` exits by itself | `f74dbae` | 11 of 11, previously 0 of 11 |
| 6 | CI workflow; end-to-end environment repaired and made manual | `d5e2672` | CI steps run in a clean Linux Node 20 container |
| 7 | `CLAUDE.md`, REA documents, decisions, corrected status files | this commit | — |

## Files modified

- **Application code (7):** `jobs.controller.ts`, `jobs.routes.ts`, `job-metrics.service.ts`, `dead-letter.queue.ts`, `meta.service.ts` (one line, for Mongoose 9 types), and new `operator.middleware.ts` and `workspace-jobs.ts`.
- **Tests:** five suites adjusted; `jobs-tenant-isolation`, `test-environment` and `support/` added.
- **Configuration:** both `package.json` and lock files, `playwright.config.ts`, `.env.example`, `.gitignore`, two workflows.
- **Documents:** `CLAUDE.md`, `.agent/`.

## Tests executed

| Check | Before R0 | After R0 |
|---|---|---|
| Backend type check | PASS | PASS |
| Backend tests | 149 of 160 PASS, 11 fail; two suites then hung | **172 of 172 PASS**, exits by itself |
| Backend lint | NOT RUN (none configured) | NOT RUN (none configured) |
| Frontend type check, lint | PASS | PASS |
| Frontend build | PASS | PASS on Windows and in a clean Linux Node 20 container |
| Backend start, production build | PASS | PASS: register, login, draft create and edit, and all main reads |
| Backend start, dev mode | PARTIAL | PARTIAL, unchanged (P3) |
| CI steps, clean Linux install, backend | Could not start | PASS |
| GitHub Actions itself | — | NOT RUN: nothing was pushed |
| Playwright | NOT RUN | NOT RUN: fixtures are broken (H9) |
| Docker production images | NOT RUN | NOT RUN |
| Live Meta, Cloudinary, Resend, Atlas | NOT RUN | **NOT RUN. No external integration is verified.** |

## Security

- Closed: cross-tenant job access (C6), tests touching the real database (H10), and all critical npm advisories (C7).
- Secret scan of all committable files found only placeholders and Resend's public test address.
- During baseline startup, the app called Resend with a dummy key for a fake address. It was rejected and nothing was sent. Tests now stop before that call.
- No real social action and no destructive database operation took place. The real database was never contacted.

## Remaining risks

1. **Mongoose 9 is untested against Atlas.** Start the backend once against a non-production Atlas database before relying on it.
2. **5 high and 6 moderate backend advisories remain.** They need major versions of `resend` (6) and `bullmq` (6), and an older `swagger-jsdoc`. The high ones are in Resend's React email renderer; this app sends plain HTML strings, so exposure looks low, but that was not proven.
3. **Frontend: 1 high and 1 moderate** in the PostCSS copy bundled with Next.js, fixed only in Next.js 16. It is used at build time on this project's own CSS.
4. `security-tenant-isolation` queries models directly, not the HTTP routes. Only the job routes have real request-level isolation tests. R1 should extend these.
5. Workspace job lists examine at most the newest 1,000 jobs in a queue state.
6. Every other audit finding is unchanged. **Connecting an account and publishing still do not work in the UI.**
7. The standalone frontend server did not answer on `localhost` five seconds after starting in a container. Cause not confirmed; Next.js binding to the container hostname is likely. It would also affect the compose health check. Belongs with C5 in R6.
8. Nothing is backed up remotely until a branch is pushed.

## Gate B

| Requirement | Result |
|---|---|
| Clean install from instructions | PASS in container |
| Type check, lint and tests in CI | Workflow ready, NOT RUN on GitHub; no formatter and no backend lint |
| Secrets excluded; placeholders only | PASS |
| Health and readiness documented | FAIL: moved to R6 with C5 |
| No unrelated repository changed | PASS |

Gate B is therefore **partly met**. The open items do not block R1.

## Recommended next milestone

**R1 — One API contract.** The mismatched response shapes (C2) are what stop Accounts, Publishing, Comments and Analytics from working, and R2 and R3 cannot be checked in the UI until they are fixed.
