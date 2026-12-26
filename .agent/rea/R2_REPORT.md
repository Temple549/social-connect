# Implementation Report — R2 Meta Connection

- Date: 2026-12-23
- Branch: `feat/r2-meta-connection`, on top of `feat/r1-api-contract` (not pushed; `main` untouched)
- Status: **PASS. A real Facebook Page and Instagram account were connected and checked. Waiting for owner approval before R3.**
- Specification: [R2_SPEC.md](R2_SPEC.md). Meta configuration: [META_SETUP.md](META_SETUP.md)

## Result

A user can connect a Facebook Page and its Instagram professional account from the Accounts screen, see what each may do, and is told clearly when something fails.

**Only the connection is proven live.** Publishing, comments, insights and ads have not been tried against Meta.

## Live evidence (2026-12-23)

Made by the owner in the browser, with the owner's own Meta app in Development mode, on commit `3d9dda3`.

| Check | Facebook Page | Instagram account |
|---|---|---|
| Meta confirms the token works | Yes | Yes |
| Permissions missing | None | None |
| May publish, manage comments, read insights | Yes | Yes |
| Token end date | None | None |
| Data access ends | 2027-03-23 | 2027-03-23 |
| Stored encrypted; absent from the accounts response | Yes | Yes |
| Records after connecting | 1 | 1 |

In an earlier run the owner connected twice, and each account still had one record. No token or authorization code appeared in the server log.

The backend ran in a temporary setup: real Meta app settings, but a throwaway database, encryption key and user, and no publishing worker. It has been removed. **The owner's normal backend has not been used for a connection yet**; see Owner actions.

### What the live test found

| Attempt | Result | Cause |
|---|---|---|
| 1 | Sign-in only, no return to the app | Facebook was in use as a Page and forced a switch to the personal profile |
| 2 | "Invalid Scopes" | The old Meta app's use cases cannot request Page permissions; a new app was needed |
| 3 | Approved at Facebook, then "Not connected" | **Our fault.** Calls were signed with the time, and Meta refuses a time in the future. This computer's clock is about 13 seconds fast |
| 4 | Connected | Diagnostic workaround in the temporary copy; confirmed the cause of attempt 3 |
| 5 | **Connected** | Project code with the fix, no workaround, clock still fast |

## What was built

- **Initiation and callback:** Facebook returns to the backend, which redirects to the app with the code in the URL fragment. The signed-in user who started must finish; a state works once, for 10 minutes. This closes C1 and an account-linking attack (R2-2).
- **Discovery and selection:** all Pages are read, with linked Instagram accounts and whether the person may publish. Only the chosen accounts are saved.
- **Tokens:** exchanged for long-lived ones, inspected, encrypted, and never sent to the browser. Connection calls are signed.
- **Status:** each account shows what it can do, missing permissions with a way to ask again, and a check that asks Meta whether the token still works.
- **Failures:** cancelled, denied, expired, reused, altered, no Pages, Meta down, rate limited and revoked each have their own outcome.
- **Logs:** codes, states and tokens are removed from logged URLs. Meta's own error text is neither logged nor returned.

Findings closed: C1, H1 and H2 for social accounts, M4 and M6 for the connection, and R2-1 to R2-7.

## Test results

| Check | Result |
|---|---|
| Backend tests | 208 of 208 PASS, including 33 for the connection |
| Frontend tests | 35 of 35 PASS |
| Type checks, frontend lint, contract check | PASS |
| Planted faults: state owner unchecked, short token kept, URLs logged in full, token unencrypted, signature missing, signature wrong | All six caught |
| Browser check with a stand-in for Facebook | PASS: cancel, declined permission, connect, ask again, revoked |
| Clean Node 20 checkout, both apps, with builds | PASS, before the last two fixes (`44fb16c`, `3d9dda3`) |
| Live connection | **PASS** |
| GitHub Actions | NOT RUN: nothing was pushed |
| Playwright | NOT RUN: still broken (H9, R6) |
| Live publishing, comments, insights, ads | **NOT RUN** |
| Cloudinary, Resend, Atlas | **NOT RUN** |

The tests had missed the clock fault because the stand-in for Meta used the same clock. It now refuses future times and wrong signatures, as Meta does.

## Owner actions

1. **Replace `META_TOKEN_ENCRYPTION_KEY` in `backend/.env`.** It is not 32 bytes, so the normal backend will not start.
2. Connect the accounts again in the normal app once it starts.
3. Correct the computer's clock. The connection no longer depends on it, but schedules do.

## Remaining limitations

1. Publishing, comment, insight and campaign calls are not signed, so keep **Require App Secret** off in Meta.
2. The publish window offers only the first account per platform.
3. A user session lasts 10 minutes and could end during a slow Facebook approval. Session renewal is still not started.
4. A revoked token is noticed only when the account is checked. Facebook and Instagram share a Page token, but each is checked on its own.
5. Instagram's "View Post" link is probably wrong (from R1).
6. Meta calls our Instagram setup legacy. It works; moving to Unified login is a future decision.
7. The Accounts screen does not warn people who are using Facebook as a Page. A hint would help; it needs approval.
8. Mongoose still warns about the `new` option.

Also not started from R1: email verification page, safe background sending, unique workspace owner, suspended-user check.

## Risks

- Only people with a role on the Meta app can connect until App Review and Business Verification are complete.
- **Do not publish to a real Page before R3.** Known faults can lose a post, and retries need care to avoid posting twice.
- Another branch, `feat/r2.2-publishing-reliability`, exists in its own worktree and still has the old signing code. It needs `3d9dda3` before any live use.

## Recommended next milestone

**R3 — Reliable publishing.** Accounts can now be connected, so publishing is the next broken step.
