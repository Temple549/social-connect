# Implementation Report — R3 Reliable Publishing

- Date: 2026-12-24
- Branch: `feat/r3-reliable-publishing`, on top of R2, with `feat/r2.2-publishing-reliability` merged in (not pushed; `main` untouched)
- Status: **PASS. One approved post was published to a real Facebook Page and checked. Instagram publishing is untested live. Waiting for owner approval before R4.**
- Specification: [R3_SPEC.md](R3_SPEC.md). Architecture and state transitions: [PUBLISHING.md](../PUBLISHING.md)

**Proven live: one text post, published now, to Facebook.** Everything else in this report was tested with Meta simulated.

## Live evidence (2026-12-24)

The owner approved the text, the Page and the action. Code: `a9aa98f`, in a temporary copy with a throwaway database.

| Check | Result |
|---|---|
| Text | `Social Connect test post. Please ignore. (R3-FB-1)` |
| Page | Home of inspiration and laughter |
| Post ID | `466975039828573_122240593574578086` |
| Requests that publish | One; Meta answered 200 |
| Seen on Facebook, through the stored link | Yes, same text and Page |
| Database | `published`, 1 attempt, lease released |
| Same job run again | Skipped; nothing sent |
| Reading its comments from Meta | Worked; 0 comments |
| Deleting it in Social Connect | Refused, as designed |
| Tokens, codes or signatures in the log | None |

A lock in the temporary copy allowed only that text, to that Page, once. It also refused a second post, "testing if it is working", which had been created in the same copy. That post never reached Meta and was cancelled. The temporary copy and its tokens were removed. **The test post stays on the Page until the owner deletes it.**

Not tried live: a scheduled time, and Meta's own errors. Instagram and images were tried on 2026-12-25: see [R5.2_REPORT.md](R5.2_REPORT.md).

## Where the work came from

An earlier session had built most of this on `feat/r2.2-publishing-reliability`. It was reviewed line by line, its tests were run again, and it was merged. R3 then fixed what the review and a full-system run found. The merge also brings an email verification page, a new header, `/health` and Docker fixes; see [R2.2_REPORT.md](R2.2_REPORT.md).

## Results by priority

| # | Priority | Result |
|---|---|---|
| 1 | Immediate publishing | Works, to one account per platform; several accounts can be offered |
| 2 | Scheduled publishing | Works; went out 163 ms after its time in the simulation |
| 3 | Persistent jobs | MongoDB holds the schedule; jobs are rebuilt. Failed comment and insight jobs are now kept (H11) |
| 4 | No duplicates | Atomic claim, lease, and a mark saved before each send |
| 5 | Retry and backoff | At most 5 attempts, 1 to 8 minutes apart with jitter, never sooner than Meta asks |
| 6 | States | One table of allowed changes, enforced on every write |
| 7 | Recovery | Every 30 seconds and at startup |
| 8 | Rescheduling | Failed and scheduled posts; only platforms without the post |
| 9 | Deletion | Posts that are not public. Also new: cancel back to draft |
| 10 | Frontend | Status per platform, reasons, next attempt, review, cancel, correct links |

## Problems found and fixed in R3

1. **Possible duplicate on Instagram.** One early "not published yet" was trusted. Now recent posts are searched and only the last check, about 7 minutes later, decides.
2. Publishing calls were not signed.
3. Failed background jobs were never captured, and retrying one could not work in development.
4. A scheduled post could not be cancelled.
5. Instagram's link was wrong. The real one is now read from Meta and checked before it is stored.
6. Only the first account per platform could be chosen.
7. **A backend whose port was taken kept publishing without an API.** Found by the full-system run. It now stops.

## Full-system run

Real server processes, MongoDB and Redis, with Meta replaced by a separate process that counts what it receives. 12 of 12 passed:

| Scenario | Sent |
|---|---|
| Publish now to both platforms | Once each |
| Scheduled post | Once, on time |
| Eight posts, two servers | Once each |
| Two rate limits, then success | Once, on the third attempt |
| Unclear answer, post exists | Once; found on the Page |
| Unclear answer, cannot confirm | Once; the user is asked |
| Deletion refused in review; rescheduled after the answer | Once |
| Server killed after sending | Once |
| Redis wiped | Once |
| Redis stopped | Accepted in 4 seconds; once after it returned |
| Permanent error | One attempt, with a reason |
| Failed post deleted | — |

Publishing, account choice, review and cancelling were also used in the browser. No token, signature or Meta error text was found in the logs.

## Checks

| Check | Result |
|---|---|
| Backend tests, real MongoDB and Redis | 230 of 230 PASS |
| Frontend tests | 50 of 50 PASS |
| Types, frontend lint, contract copy | PASS |
| Clean Node 20 checkout, both apps, with production builds | PASS |
| Eight faults planted on purpose | Seven caught. The eighth removed a check that proved unnecessary; it was deleted and a test added |
| Docker images | NOT RUN after the merge; built in R2.2 |
| GitHub Actions | NOT RUN: nothing was pushed |
| Playwright | NOT RUN: still broken (H9, R6) |
| Real publishing, Facebook text post | **PASS** |
| Real publishing, Instagram or images | **NOT RUN** |

## Encryption key

`META_TOKEN_ENCRYPTION_KEY` in `backend/.env` is now 32 bytes. The owner replaced it with the command provided. The file is ignored by Git and has never been committed. The value was not displayed.

## Limitations

1. **Exactly-once delivery cannot be promised**, because Meta offers no way to recognise a repeated request. The remaining cases are listed in PUBLISHING.md.
2. Posts already on Facebook or Instagram cannot be deleted from here (existing decision). Meta's Pages API does allow it for Facebook.
3. Facebook: text, or one image. Instagram: exactly one JPEG. A wrong image is reported when publishing, not when scheduling (R5).
4. Comments and insights on published posts have not been tested live (R4).
5. A Facebook photo without a caption cannot be recognised after an unclear answer, so it goes to review.
6. The development Compose file has known faults and is untested.

## Risks

- **At the first start with this version, waiting posts less than an hour late are published**, and later ones are marked failed. Check for old scheduled posts first. The local database needs a password, so it was not inspected.
- Real Meta may behave differently from its documentation. The live test is meant to show this.
- While the Meta app is unpublished, posts may be visible only to people with a role on it, and become visible when it goes live.

## Live tests

Each is one post, published once, with its own approval. Facebook is done; Instagram is not approved.

| | Facebook | Instagram |
|---|---|---|
| Account | Home of inspiration and laughter | tampolo.809 |
| Text | `Social Connect test post. Please ignore. (R3-FB-1)` | `Social Connect test post. Please ignore. (R3-IG-1)` |
| Image | None | A plain test image, uploaded to the project's Cloudinary |
| Operation | Publish now, one request | Publish now, one container and one publish request |

Afterwards the post is read back from Meta and compared with the database. Social Connect cannot delete it; the owner removes it by hand.
