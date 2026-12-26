# Specification: M1, ready for the stores (first half)

- Part of [MOBILE_LAUNCH_PLAN.md](MOBILE_LAUNCH_PLAN.md)
- Status: see "Result"
- Owner approval: chat, 2026-12-26: "Yes, start M1"

## Problem and outcome

An installed app can stay old for months while the server changes. People then see faults nobody can explain.
**Outcome:** an app that is too old says so and leads to the store. And the app can be used with large text, a
screen reader and on small phones.

## Scope

### Included
1. "Please update", for apps the server no longer understands.
2. Large text, screen readers, small phones.
3. iPhones only at first.
4. A list for the owner to go through the app on a real phone: [MOBILE_PHONE_CHECK.md](MOBILE_PHONE_CHECK.md).

### Excluded, until the website has them
Deleting an account and the legal pages (web part 3), crash reports (web part 1). Also a friendly "there is a newer
version" and repairs over Expo's update service (part M3).

## User journey

| State | What happens |
|---|---|
| New enough | Nothing is seen |
| Too old | A full screen: "Please update". A button to the store, if the app is in one, and "Check again" |
| No connection, or a server without this answer | Nothing is seen. The app is never blocked because it could not ask |
| Coming back after 6 hours or more | Asked again. What was open stays open behind the screen |

## API contract

| Method and path | Auth | Response |
|---|---|---|
| `GET /mobile/app` | none | `minimumVersion`, `stores.ios`, `stores.android` (address or null) |

The values are in `backend/src/mobile/app-version.ts`, not in a setting: whoever makes a change that old apps cannot
understand raises the number in the same commit.

## Domain rules

- Versions are three numbers and are compared as numbers: 1.10.0 is newer than 1.9.0.
- An answer that cannot be read never blocks.
- The version is the one of the running code, `version` in `mobile/app.json`.

## Security and privacy

The request says nothing about the person or the phone. Store addresses come from our own server's code.

## Acceptance criteria

1. With a higher minimum the screen appears and nothing behind it can be used.
2. With an equal or lower one, no answer, or nonsense, nothing is seen.
3. After the server allows the version again, "Check again" opens the app.
4. At 1.6 times the text size, on a phone of 360 × 640, every text and button on every screen can be read and pressed.
5. Every button and picture has a name for screen readers.

## Risks and way back

A number set too high would lock everybody out. The server is changed back; no new app is needed.

## Result (2026-12-26)

| Check | Result |
|---|---|
| Too old, new enough, nonsense from the server, "Check again" | PASS in the browser preview |
| 11 screens and sign-up at 1.6 times the text size, 360 × 640 | PASS after four repairs: names in the bottom bar, dates in the post list, long email addresses, sign-up |
| Every button has a name | PASS on the same screens |
| Backend tests | 406 of 406 PASS, 1 of them new |
| App tests | 7 of 7 PASS, 2 of them new |
| Types, lint, contract copies, Android and iPhone bundles | PASS |
| On a real phone | The owner went through [MOBILE_PHONE_CHECK.md](MOBILE_PHONE_CHECK.md) on 2026-12-26 and reports "All worked" |

The text size was simulated in a browser, which knows no text size setting of its own. A screen reader was not tried by Claude; it is point 21 of the owner's list.
