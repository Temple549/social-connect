# Mobile app

The Android and iOS app in `mobile/` (Expo, React Native). It follows the milestones on the
backend and web branches: only finished, working steps are brought over. Setup is in
[mobile/README.md](../mobile/README.md).

## Milestones followed

| Milestone | In the app |
|---|---|
| R0, R1 | Shared API contract, one error format, pagination, password reset request |
| R2 | Meta connection through the backend, permissions per account, connection check, separate ads sign-in |
| R2.2, R3 | All post states, publish now on the server's clock, reschedule, cancel, delete, review of unconfirmed posts, links to posts |
| R4 | Comment threads, times and paging, Meta's current metrics, missing numbers shown as missing, ad spend in its own currency |
| R5.1 | "Ready to publish?" for each platform while writing, reasons and a preview before publishing |
| R5.2 | "Fit for Instagram": shape, position or white borders; Instagram gets the copy, Facebook the original |
| R5.3 | Month calendar from the server, "Change time" that refuses outdated moves, one time zone per workspace for every time shown or chosen |

Followed up to `feat/r5.3-calendar` at `0f88b8d`. R5.4 (staying signed in) is being built there. **It will
overlap with this app's own renewable sessions; compare the two before merging it.**

## What the app adds to the backend

Everything is in `backend/src/mobile/`, mounted at `/api/v1/mobile`. The web app's endpoints and
responses are unchanged.

- **Renewable sessions.** The app signs in through `/mobile/auth` and also gets a refresh token:
  random, valid for 60 days, replaced on every use, stored only as a SHA-256 hash. Reusing a
  replaced token after a 60-second grace period ends that sign-in; the grace period covers a
  phone that lost the response. The web app's session renewal remains a separate, open decision.
- **Meta sign-in that returns to the app.** `/mobile/meta/connect` marks the signed OAuth state.
  For a marked state the existing Meta redirect goes to `socialconnect://auth/callback` instead
  of the web page. An app that intercepted the link could not use it: finishing needs the session
  of the person who started.

Shared files touched: `app.ts` (mounts the folder), `auth.service.ts` (exports a function),
`meta.service.ts` and `meta-callback.controller.ts` (the optional marker), `package.json` (one test).

## Decisions

- One photo per post, converted to JPEG: Facebook accepts at most one image, Instagram exactly one JPEG.
- Time zone, calendar and fitting rules are generated copies of the web app's pure files, so both agree.
  The system date pickers only know the phone's zone, so they are used for plain clock numbers, which
  are then read in the workspace's zone. Phones cannot list time zones; `src/lib/zones.ts` holds the names.
- The fitting maths is a generated copy of the web app's `lib/image/instagram-fit.ts`. Making the file
  differs: a phone crops the original pixels, but cannot add borders, so "Show the whole photo" (and any
  PNG) saves a capture of the preview, at most 1,080 pixels wide.
- An installed app can be older than the server, so an unknown value in a response is tolerated.
- Push notifications wait for a later version.

## Open

- Never run on a physical device or simulator, or against the real Meta. Check cropping, borders and the
  camera there first: the preview used for testing draws copies the way a browser does.
- Check times on a real phone, above all around midnight: phones use a different engine for time zones than
  the browser used for testing.
- **Security: resetting a password does not end app sign-ins yet.** R5.4 adds this for the web app in the same
  code, so close it here when that step is merged, before any release.
- App stores require account deletion in the app; the backend does not offer it.
- The app identifiers and icon are placeholders.
