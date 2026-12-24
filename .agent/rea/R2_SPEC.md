# Feature Specification — R2 Meta Connection

- Phase: R2 (Gate D)
- Status: Implemented; see [R2_REPORT.md](R2_REPORT.md)
- Owner approval: chat, 2026-12-23, with scope and strict requirements
- Meta configuration and sources: [META_SETUP.md](META_SETUP.md)

## Outcome

A user connects a Facebook Page or Instagram professional account from the Accounts screen, sees what it can do, and is told clearly when something fails.

## Three separate kinds of access

| Step | What it proves | What it does not prove |
|---|---|---|
| 1. Facebook sign-in | Who the person is, and which permissions they granted | That they manage any Page |
| 2. Page access | They have a role on a Page; gives a Page token | That the role allows publishing, or that Instagram is linked |
| 3. Instagram access | A professional account is linked to that Page | That Instagram permissions were granted |

Each is checked and reported separately, per account.

## Problems found

| ID | Problem |
|---|---|
| C1 | Meta returns the user to an API endpoint that shows JSON |
| H1 | Short-lived tokens are never exchanged; expiry is never recorded |
| H2 | Permissions for Facebook posting, comments and both insights features are never requested |
| R2-1 | The authorization code and state are written to the server log as part of the URL |
| R2-2 | **Account-linking attack:** the callback needs no sign-in. Someone could send a victim their own authorization link, and the victim's Pages would then be offered in the attacker's workspace |
| R2-3 | Declined permissions are never detected; the account still shows as fully connected |
| R2-4 | Only the first page of a user's Pages is read |
| R2-5 | Calls to Meta have no time limit, and a network failure becomes a 500 |
| R2-6 | A revoked token still shows as connected |
| R2-7 | React runs the callback effect twice in development, so the second run would reuse a spent state |

## Flow

```text
Accounts ── GET  /social-accounts/meta/connect ──► Facebook dialog (state, permissions)
Facebook ── GET  /social-accounts/meta/callback ─► 302 to frontend /auth/callback#code&state
Frontend ── POST /social-accounts/meta/callback ─► signed-in user finishes the connection
             check state belongs to this user → use it once → exchange code → long-lived token
             → inspect token → list Pages and Instagram accounts
User picks ─ POST /social-accounts/meta/select ──► Page token → inspect → encrypt → save
Later ────── POST /social-accounts/meta/:accountId/verify ─► ask Meta if the token still works
```

- The registered redirect URI does not change. The code travels in the URL **fragment**, which browsers never send to a server, and the page removes it at once.
- Finishing requires the same signed-in user and workspace that started. A state from someone else is refused **without** being used up.

## Contract changes (R1 rules kept; additions only, except the callback)

- `metaCallback` (GET) becomes a redirect. `completeMetaConnection` (POST) returns the discovery result.
- New: `verifySocialAccount`. `connectMeta` accepts `rerequest=true`, to ask again for declined permissions.
- `SocialAccount` gains `capabilities` (publish, comments, insights; `null` if unknown), `missingPermissions`, `dataAccessExpiresAt` and `lastCheckedAt`.
- Discovery gains `missingPermissions`, and `canPublish` for each Page.

## Failure behaviour

| Case | Result |
|---|---|
| Cancelled or denied | "Nothing was connected", with a way to try again |
| Some permissions declined | Connects, lists what is missing, offers to ask again |
| State expired, reused, altered or not yours | 400, start again |
| Code refused or expired | 400, start again |
| No Pages | Explains who can connect |
| Meta down, slow or limiting requests | 502 or 429; nothing changes |
| Token revoked | Account shows as expired, with Reconnect |
| Token cannot be decrypted | Account shows an error, with Reconnect |

## Security

Tokens are encrypted at rest and never leave the backend. Calls to Meta are signed (`appsecret_proof`). Sensitive URL values are removed from logs. Meta's error text is not returned or logged.

## Acceptance criteria

Every case above has an automated test through the real app, with only Meta's network replaced. Duplicate connections are impossible, including at the same moment. **Live success is claimed only after a real connection has been made and checked.**

## Out of scope

Publishing reliability (R3), metric names (R4), revoking access at Meta on disconnect (existing decision: disconnect is local), webhooks, data-deletion callback (R6).
