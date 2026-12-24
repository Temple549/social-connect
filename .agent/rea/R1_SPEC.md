# Feature Specification — R1 One API Contract

- Phase: R1
- Status: Implemented; verification in R1_REPORT.md
- Owner approval: chat, 2026-12-23, with ten requirements

## Problem and outcome

The frontend's hand-written types do not match what the backend sends, so connected accounts never appear and comments, analytics and publication status crash on real data. After R1, both sides use one Zod definition, and tests fail if they drift.

## Existing contract problems

| Module | Backend sends | Frontend expects | Effect |
|---|---|---|---|
| Accounts | Bare array | `{ accounts }` | Connected accounts never appear |
| Accounts (ads) | `id` and `adAccountId` | Sends `adAccountId` where `id` is required | Ads sync always fails |
| Publishing | `_id`, status `publishing`, `error.message` | `id`, no `publishing`, `failureReason` | Crash; failure reason hidden |
| Publishing | Requires a future `scheduledAt` | "Publish now" sends the current time | Always rejected |
| Comments | `_id`, no provider time | `id`, `createdTime` | Crash; replies sent to `undefined` |
| Analytics | `_id`, `name`, `measuredAt` | `id`, `metricType`, `retrievedAt` | Crash; repeated snapshots summed |
| Errors | `{ message }`, `{ error }` or `{ success, error }`; many 4xx sent as 500 | `{ message }` | Real messages lost |
| Lists | Unbounded, or silently capped at 100 or 500 | Everything | No way to reach later items |

## Agreed contract

1. **Source of truth:** `backend/src/contracts/` (Zod, no other imports). `npm run contracts:sync` copies it to `frontend/lib/contracts/`; CI fails if the copy differs. A copy avoids turning two independently deployed apps into a monorepo.
2. **Registry:** every endpoint is one entry with method, path, access, parameters, body, response and status. It drives request validation, response checking, the typed frontend client and the OpenAPI document.
3. **Success:** `{ "data": ... }`.
4. **Growing lists:** `{ "data": [...], "pagination": { page, limit, total, totalPages } }`, with `?page=1&limit=20`, at most 100.
5. **Errors:** `{ "error": { "code", "message", "data"? } }`; field errors in `error.data.fields`.
6. **Dates:** ISO 8601 UTC strings. **Missing values:** `null`, never omitted.
7. **Identifiers:** `id`, never `_id`.
8. **Publish now:** `scheduledAt: "now"`; the server's clock decides. Any other value must be a future time.
9. **Responses are parsed before sending**, so undeclared fields such as tokens cannot leak.

This is a breaking API change. The only known consumer is this frontend, and both change together.

## Acceptance criteria

- Every Express route is in the registry, and every registry entry is a route.
- Real responses from the running app match the contract for all four modules, for success and failure.
- The frontend parses responses with the same schemas, and its screens render them.
- Expected client mistakes return 4xx in the standard format, never 500.
- Raw Meta error text never reaches the client.
- Existing tests still pass.

## Out of scope

- OAuth redirect, token lifetime and permissions (R2); queue reliability and retries (R3); metric names and permissions (R4).
- Roadmap R1 items not in the approved objective: session renewal, email verification page, unique workspace owner, suspended-user check. **Not started; reported at the end.**

## Test plan

- Backend: real app, real MongoDB and Redis, real HTTP. Only Meta's network boundary is replaced, in tests only.
- Frontend: client and screens tested against contract-valid and invalid responses.
- Browser: seeded local records through the real backend.

## Risks and rollback

Frontend and backend must be deployed together. The work is on its own branch and changes no stored data, apart from one new optional comment field (`postedAt`).
