# Sorowave

Called "Social Connect" until 2026-12-26. What people read uses `APP_NAME` from `backend/src/contracts/brand.ts`.
Names that only programs see (Cloudinary folder, cookies, browser storage, packages, containers) keep the old one, because
changing them loses data.

Existing application under repair. Extend what is here; do not rebuild it.

@.agent/AGENT.md
@.agent/RULES.md
@.agent/rea/ROADMAP.md

## Before changing code

- Follow `.agent/rea/REA_EXECUTION_LOOP.md`. A phase passes only with the evidence listed in `.agent/rea/QUALITY_GATES.md`.
- Read `.agent/STATE.md` for the current milestone, and `.agent/rea/DISCOVERY_REPORT.md` for known defects (IDs such as C2 or H3).
- **Stop for the owner's approval at the end of every milestone.** This overrides step 11 of `.agent/LOOP.md`.
- Write a spec from `.agent/rea/templates/FEATURE_SPEC.md` before each feature.

## Commands

| Task | Backend (`backend/`) | Frontend (`frontend/`) |
|---|---|---|
| Develop | `npm run dev` (port 5000) | `npm run dev` (port 3000) |
| Type check | `npx tsc --noEmit` | `npx tsc --noEmit` |
| Lint | none configured | `npm run lint` |
| Test | `npm test` | `npm test`; the Playwright suite is broken (H9) |
| Build | `npm run build` | `npm run build` |

The mobile app is in `mobile/` (see `.agent/MOBILE.md`): `npm run typecheck`, `npm run lint`, `npm test`, and
`npm run contracts:sync` after a change to the API contract.

Do not run `next build` while `next dev` is running: both write to `.next`.

## API contract

`backend/src/contracts/` is the single source for request and response shapes. After
changing it, run `npm run contracts:sync` in `backend/`. Never edit
`frontend/lib/contracts/` or declare response types by hand. See
`backend/src/config/API_README.md`.

## Publishing

Read `.agent/PUBLISHING.md` before changing anything that publishes. Never add a retry that skips
its outcome checks: that is how duplicate posts happen.

## Backend tests

`npm test` needs a local MongoDB replica set and Redis. It ignores `backend/.env`
and refuses any database that is not on this machine or not named `*_test`.
Defaults are ports 27017 and 6379; override with `TEST_MONGODB_URI`,
`TEST_REDIS_PORT` and `TEST_REDIS_DB`. Never weaken that check in
`backend/src/tests/support/test-environment.ts`.

## Safety

- Never print, commit or test with values from `.env`.
- Never publish, comment, reply or delete on a real social account without explicit approval for that exact action.
- Do not call Meta, Cloudinary or email integrations verified unless a live test was run.
