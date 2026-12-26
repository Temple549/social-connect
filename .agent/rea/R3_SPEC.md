# Feature Specification — R3 Reliable Publishing

- Phase: R3 (Gates E, F)
- Status: Approved
- Owner approval: chat, 2026-12-24, with ten priorities and strict requirements
- Design and state transitions: [PUBLISHING.md](../PUBLISHING.md)

## Outcome

A post goes out when the user asked, is never sent again while its outcome is unknown, and always ends in a state the user can act on.

## Starting point

`feat/r2.2-publishing-reliability` already covered most of R3. It was reviewed line by line, found sound, and merged. This milestone closes what that review found missing.

| Priority | From R2.2 | Added in R3 |
|---|---|---|
| 1 Immediate, 2 scheduled publishing | Yes | Choice of account when several are connected |
| 3 Persistent jobs | MongoDB is the record; Redis persistence on | Failed comment and insight jobs are kept and can be retried (H11) |
| 4 Duplicate prevention | Atomic claim, lease, saved "submitted" mark | — |
| 5 Retry and backoff | Classification, 5 attempts, jitter | Clear messages for Instagram image and account problems |
| 6 State management | Yes | Cancelling returns a post to draft |
| 7 Recovery and reconciliation | Yes | Instagram: "not published" is believed only at the last check |
| 8 Rescheduling | Yes | — |
| 9 Deletion | Posts that are not public | — |
| 10 Frontend | Yes | Cancel button, correct "View Post" link |
| Security | Tokens never leave the server | Publishing calls are signed (`appsecret_proof`) |

## Problems found in the review

| ID | Problem |
|---|---|
| R3-1 | After an unclear Instagram answer, `FINISHED` at the first check (30 seconds later) queued the post again. Meta does not say how fast that status changes, so a slow success could be sent twice |
| R3-2 | Publishing calls are not signed, so "Require App Secret" cannot be turned on |
| R3-3 | Dead-letter listeners watch no queue. Retrying a dead-letter job loads a `.js` file that does not exist in development |
| R3-4 | A scheduled post cannot be returned to draft |
| R3-5 | Instagram's link is built from an ID that Instagram does not use in links |
| R3-6 | Only the first connected account per platform can be chosen |

## What Meta says (checked 2026-12-24)

- A container's status should be read at most once a minute, for no more than 5 minutes. `FINISHED` means ready to publish; `PUBLISHED` means published.
- Instagram allows 100 API posts in 24 hours.
- A Page post can be deleted with `DELETE /{page_post_id}`. Nothing about deleting was found on the Instagram media page that was read.

Sources on developers.facebook.com: `/documentation/instagram-platform/content-publishing`, `/documentation/instagram-platform/instagram-graph-api/reference/error-codes`, `.../ig-container`, `/documentation/pages-api/posts`.

## Contract changes (additions only)

- `POST /content/:id/unschedule` returns the post. 409 if nothing is waiting, or if it is already being published.
- `Publication` gains `platformUrl`, `null` when unknown.

## Failure behaviour

Listed in PUBLISHING.md. New: if the link cannot be read, the post stays Published without a link.

## Acceptance criteria

Every requirement has a test against real MongoDB and Redis, with only Meta's network replaced. The stand-in for Meta refuses unsigned calls. **Nothing is sent to a real account without the owner's approval of the exact content, account and action.**

## Out of scope

Deleting posts on Facebook or Instagram (existing decision), Facebook video, per-platform checks before scheduling (R5), metric names (R4).
