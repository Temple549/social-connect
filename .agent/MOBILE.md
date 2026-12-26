# Mobile app

The app is called **Sorowave** since 2026-12-26, like the website and the emails. Its texts take the name from the shared `APP_NAME`; `app.json` cannot, so a test compares them. The Meta app is renamed by the owner.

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
| R5.4 | The same server-side login as the web app; a new password ends it, and the app says so |
| R5.5 | A bell on every main screen and its list; it updates only while the app is open |
| R5.6, R5.7 | Already so in the app: photo and caption on one screen, every photo becomes a JPEG. Added: trying again after a lost answer leaves one photo |
| R5.8 | Home reads `GET /dashboard`: what needs you, coming up, latest posts with their numbers, comments to answer (opens that comment's post and platform in the inbox), drafts, and first steps for a new user |
| R5.9 | Settings screen (from Profile): name, workspace name, time zone, email state, password, other devices |
| R5.10 | Appearance in Settings: same as this phone, light or dark. Kept on the phone (`lib/appearance.ts`); also turns the system's date pickers, keyboards and alerts |
| R5.11 | Film or choose a video. Checked on the phone, sent to Cloudinary in parts (`lib/video/`), goes on after a break. An uploaded video loads only after a tap, to save data and Cloudinary credits |
| R5.12 | "Video" or "Reel" for Facebook when publishing. Rescheduling keeps the last choice, and the post says "Facebook Reel" |
| R6.1 | The limits against guessing passwords count per person and address, also for signing in from the app; new accounts from the app are limited like those from the website. Crashes of the app itself are not reported yet: R6.1 reports only the server's errors |

Followed up to `feat/sorowave-name` at `7529054`. The owner published a video and a Reel for real from the website on 2026-12-26. The owner went through the app on a phone the same day ([MOBILE_PHONE_CHECK.md](MOBILE_PHONE_CHECK.md)).

## What the app adds to the backend

Everything is in `backend/src/mobile/`, mounted at `/api/v1/mobile`. The web app's endpoints and
responses are unchanged.

- **Apps that are too old.** `/mobile/app` names the oldest version that still works. Raise the number in
  `backend/src/mobile/app-version.ts` only together with a change that old apps cannot understand.
- **Sign-in for the app.** `/mobile/auth` uses the web app's own login records (`session.service.ts`), so
  both end in the same ways. A browser gets the login in a protected cookie; the app gets it in the answer
  and keeps it in the iOS Keychain or Android Keystore-backed storage. It counts as "Keep me signed in":
  30 days in all, 7 days without opening the app. The app's earlier refresh tokens were removed.
- **Before signing in.** One screen (`app/welcome.tsx`, `components/auth/`) holds the opening, logging in,
  signing up and asking for a new password, in the style of a video the owner chose (2026-12-26). The
  buttons for Google, Apple and others in that video are left out: the server cannot sign in with them.
  The opening plays only when the app starts, and not at all if the phone asks for less motion.
- **Password and other devices.** `/mobile/auth/account`, `/change-password` and `/sign-out-others` call the
  web app's `account.service.ts`. The website says which login is asking with a cookie; the app sends its
  login token instead, and receives the new one. If that answer is lost, the app has to sign in again.
- **Meta sign-in that returns to the app.** `/mobile/meta/connect` marks the signed OAuth state.
  For a marked state the existing Meta redirect goes to `socialconnect://auth/callback` instead
  of the web page. An app that intercepted the link could not use it: finishing needs the session
  of the person who started.

Shared files touched: `app.ts` (mounts the folder),
`meta.service.ts` and `meta-callback.controller.ts` (the optional marker).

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

The launch is planned in [MOBILE_LAUNCH_PLAN.md](MOBILE_LAUNCH_PLAN.md); part M1 is under way.

- Checked by the owner in Expo Go on one phone. Connecting accounts from the app was never tried with the real Meta: it needs the server online.
- App stores require account deletion in the app; the backend does not offer it.
- The app identifiers and icon are placeholders. The identifiers still carry the old name; see the launch plan, part M2.
