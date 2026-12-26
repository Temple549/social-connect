# Feature Specification — R0 Safe Baseline

- Phase: R0 (Gate B)
- Status: Implemented; verification in R0_REPORT.md
- Owner approval: chat, 2026-12-23, with ten conditions. Docker test services approved separately the same day.

## Outcome

Existing work is saved, tests cannot touch real data, tenants cannot see each other's jobs, known critical advisories are patched where that is non-breaking, and CI can run.

## Changes and acceptance criteria

| # | Objective | Acceptance criteria |
|---|---|---|
| 1 | Tests never use real services | `npm test` ignores `.env` values; a database that is not local, or whose name does not end in `_test`, is refused before connecting |
| 2 | Job endpoints respect tenancy | User A cannot list, read or retry user B's jobs; user A still sees their own; system-wide figures need an operator |
| 3 | Patch critical advisories | No critical advisory in runtime packages; type check, lint, tests and build still pass |
| 4 | Isolation suite runs | 11 of 11 pass as part of `npm test` |
| 5 | `npm test` finishes | Exits by itself with a correct exit code |
| 6 | CI is able to run | Backend starts with the CI environment; type check, lint and tests are separate steps |
| 7 | REA works with Claude Code | `CLAUDE.md` points to the project rules, REA gates and roadmap |

## Out of scope

Every R1–R6 finding, including response shapes, OAuth redirect, publishing, Docker and the end-to-end test rewrite. No refactoring.

## Security and privacy

- Operator access is denied by default and configured only through `OPERATOR_USER_IDS`.
- Another workspace's job gets the same response as one that does not exist.
- No secret is printed, committed or used in tests.

## Risks and rollback

Each change is its own commit and can be reverted alone. Nothing changes stored data. `main` is untouched and nothing is pushed.
