# R0 Baseline — state before any fix

- Date: 2026-12-23
- Code under test: commit `1638bc3` (existing work, unmodified), in an isolated copy
- Services: disposable local MongoDB 7 (replica set) and Redis 7. The real database was not contacted.
- One external call: a startup check registered a fake user, so the app called Resend with a **dummy** key. Resend rejected it; no email was sent. Later runs block this path.

## Results

| Check | Result |
|---|---|
| TypeScript, backend and frontend | PASS |
| ESLint, frontend | PASS |
| ESLint, backend | NOT RUN: no lint configuration exists |
| Frontend production build | PASS |
| Backend startup, production build | PASS: serves requests, registers a user |
| Backend startup, `npm run dev` | PARTIAL: serves requests, worker setup fails (P3) |
| Frontend startup | PASS: `/`, `/auth/login`, `/dashboard` return 200 |
| Backend suites | 20 of 21 pass their assertions; see P1 and P2 |
| Installed packages and lock files | CONSISTENT |
| Playwright | NOT RUN: setup is broken (P5) |
| Live Meta, Cloudinary, Resend | NOT RUN |

## Failures that existed before R0

| ID | Failure | Handled in |
|---|---|---|
| P1 | `security-tenant-isolation`: 0 of 11 pass. It never connects to a database and is missing from `npm test` | R0 |
| P2 | `publication-orchestrator` and `scheduling` pass every test, then never exit because Redis stays open, so `npm test` hangs | R0 |
| P3 | In dev mode `import('../config/redis.js')` fails, so dead-letter setup fails with a misleading "Redis may not be available" message | R3 (H11) |
| P4 | `npm test` uses `MONGODB_URI` from `.env`, the real database | R0 |
| P5 | CI cannot start the backend: no `RESEND_API_KEY`, a 34-byte encryption key, the wrong frontend port, and MongoDB without the replica set that registration needs | R0 |
| P6 | `/jobs` exposes other workspaces; `/jobs/workspace` always returns 401 | R0 |
| P7 | Critical advisories in Next.js and backend packages | R0 |
| P8 | `/auth/verify-email` returns 404 | R1 |
| P9 | Container health check path `/api/v1/` returns 404 | R6 (C5) |
| P10 | An unregistered queue name returns 500 | R1 (H6) |

## Configuration inconsistencies

- `RESEND_API_KEY` is required at startup and `MAIL_FROM` is needed to send, but both are missing from `docker-compose.yml`, `.env.docker.example` and CI. CI is fixed in R0; Docker in R6.
- `multer` is a runtime import listed under `devDependencies` (R6).
- Five `@radix-ui` packages are installed but never imported.
- No Node version is declared. Docker and CI use 20; this machine runs 26.
