# Implementation Report — R4 Comments, Analytics, Ads

- Date: 2026-12-24
- Branch: `feat/r4-engagement`, on top of `feat/r3-reliable-publishing` (not pushed; `main` untouched)
- Status: **PASS with Meta simulated. No live check yet. Waiting for owner approval before R5.**
- Specification, metric list and sources: [R4_SPEC.md](R4_SPEC.md)

**Nothing in this milestone was tried against the real Meta.** No reply was sent and no real account was read.

## Main finding

Insights could never have worked. The app asked for `post_engagements`, which Meta's documentation does not list, and for Instagram metrics Meta has withdrawn for new posts. One wrong name makes Meta refuse the whole request. The old tests accepted any name, so they passed.

The new stand-in for Meta refuses unknown metrics, unknown comment fields and unsigned calls.

## What changed

**Comments**
- Reply is offered on Facebook; the app was reading a field that does not exist.
- Author names on Instagram; replies shown under their comment; all pages read, up to 1,000 Facebook or 500 Instagram comments.
- A sticker or photo comment no longer breaks the list. Comments removed on the platform disappear.
- If Meta does not confirm a reply, the user is told to look before trying again. A reply that was sent is not reported as failed because it was already stored.

**Analytics**
- Eleven metrics, each with Meta's own name. Missing numbers say "Not available", with the reason.
- If Meta retires one, the others still load.
- Totals come from the newest reading of every post, not the latest 500 readings. Facebook and Instagram stay apart.
- Collection runs for 30 days per post, less often as it ages, and stops when the account is disconnected.

**Ads**
- Spend in the account's currency instead of always dollars; all campaigns read; expired access shown with "Connect again"; the token is removed on disconnect.

**Accounts**
- Posts published from now on keep working after the account is disconnected and connected again. Older posts do too, once read while the original connection still exists.
- A refused token marks the account expired instead of failing silently.

## Checks

| Check | Result |
|---|---|
| Backend tests, real MongoDB and Redis | 235 of 235 PASS, 21 of them new |
| Frontend tests | 51 of 51 PASS |
| Types, frontend lint, contract copy | PASS |
| Clean Node 20 checkout, both apps, with production builds | PASS |
| Eight faults planted on purpose | Seven caught at once; the eighth after a missing case was added |
| Whole app in the browser, Meta simulated | PASS: analytics, a reply, an Instagram-only post, ads, automatic collection |
| Real comments, insights, ads | **NOT RUN** |
| Docker images, GitHub Actions, Playwright | NOT RUN |

Two old test files that imitated the database call by call, and five similar tests in a third, were removed. The new suite covers the same rules with a real database.

## Limitations

1. **Facebook gives post insights only for Pages with 100 or more likes.** Smaller Pages will see "Not available".
2. Instagram numbers can be 48 hours late.
3. `viewers` is ten days old at Meta. If it is not available yet, only that number is missing.
4. Ads need `ads_read`, which has not been added to the Meta app, and `ads_read` needs its own connection.
5. Readings stored before R4 under the old names are kept but no longer shown.
6. The comments page lists only posts published everywhere they were sent; a post that failed on one platform is reached from its own page.
7. Hiding or deleting comments, and charts over time, are not included.

## Risks

- Real answers may differ from the documentation, as R2 showed. A read-only live check would settle this without posting anything.
- Deploy the backend and frontend together.

## Recommended next step

A **read-only live check**: connect, then read the comments and insights of the real test post or another recent post. Then R5, Missing V1 features.
