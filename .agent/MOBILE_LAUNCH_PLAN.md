# Mobile app: plan for the launch

- Date: 2026-12-26
- Status: **M1 approved on 2026-12-26; its first half is built, see [MOBILE_M1_SPEC.md](MOBILE_M1_SPEC.md). Everything after M1 waits for the owner's approval. Nothing is bought or online.**
- Belongs to [rea/R6_PLAN.md](rea/R6_PLAN.md), the launch of the website and server. "Web part" means a part of that plan.
- Rules and prices were read on the official pages on 2026-12-26; sources at the end.

## Goal

People install Social Connect from Google Play and the App Store, and it works anywhere, without the owner's computer.

## Three stages

| | A: the owner's phone | B: testers | C: open for everybody |
|---|---|---|---|
| Who has it | The owner | At least 12 people on Android; invited people on iPhone | Everybody |
| How it gets there | A file from Expo (Android) or TestFlight (iPhone) | Google Play closed test, TestFlight | Google Play, App Store |
| Needs first | Web part 4: the server online | Stage A, and web part 3: deleting an account, privacy policy | Web part 6: Meta's review |
| Waiting for others | Hardly any | **14 days without a break**, a Google rule | Reviews by Google and Apple |

**Why C waits for Meta.** Until Meta has approved the permissions, only people added to the Meta app by hand can connect a Facebook Page. Strangers would install an app that cannot do its work, and leave bad ratings. The 14 days of stage B can pass while Meta reviews.

## What is ready, and what is missing

| | State |
|---|---|
| All functions of the website up to R5.12 | Ready, tested in a browser with Meta and Cloudinary simulated |
| Android level 36, which Google demands of new apps | Ready: set by the versions in use |
| Photos and videos on a real phone, keyboard, midnight times, smooth waves | Checked by the owner in Expo Go on 2026-12-26: "All worked" |
| Connecting Facebook from the app | **Cannot work before the server has an https address** |
| Deleting one's account in the app | Missing. Google and Apple refuse apps without it |
| Privacy policy and terms, linked in the app | Missing |
| Final name, logo and app identifier | The name is decided; logo and identifier are placeholders |
| Telling people that their app is too old | Built |
| Reports of crashes | Missing |

## Parts

Each part gets its own specification, tests and approval.

### Part M1: Ready for the stores (no cost)

| Work | Why |
|---|---|
| Go through the app on a real phone, with a list of about 20 points; repair what is found | Some parts only run on a phone, such as reading videos |
| "Please update" when the app is too old for the server | Unlike a website, installed apps stay old for months |
| Links to the privacy policy and terms, in Settings and at sign-up | Required by both stores |
| "Delete my account" in Settings | Required by both stores. The deletion itself is built once, on the server, in web part 3 |
| Crash reports, with the same service as the website | Nobody sees a crash on somebody else's phone |
| Large text, screen readers, small and large phones | Part of web part 5 as well |
| iPhones only at first, no iPads | iPads need their own pictures for the store and their own tests |

The first two can start now. The others wait for web parts 1 and 3.

### Part M2: Names that can never change

- **The identifier**, now `com.socialconnect.mobile`. After the first upload it is fixed for ever. It should follow the web address, which will be sorowave.com, once the owner has bought it.
- **The name.** Decided by the owner on 2026-12-26: "Sorowave" under the icon and in the app, because "Social Connect" is taken on Google Play. In the stores "Sorowave: PostInPlace". Both names must appear there: developers report that Apple refuses apps whose store name differs from the name on the phone. Free in both stores and as .com on that day. Trademarks are not checked.
- **Still under the old name on purpose:** the identifier, the `socialconnect://` link and the Expo project name. They are seen by nobody and are changed together, once the web address is chosen.
- **The logo.** The same one as for the website and Meta (M9).

### Part M3: On the owner's phone (stage A)

- Join the app's branch with the website's in web part 2. **The server that goes online must contain `backend/src/mobile/`; without it nobody can sign in to the app.**
- Build with Expo's service, in the cloud. Neither Android Studio nor a Mac is needed.
- Try for real, with the owner's approval for each public post: sign in, connect Facebook and Instagram, one photo, one video, one scheduled post, one reply.
- Decide how small repairs reach people: through the stores only, or also directly over Expo's update service.

### Part M4: Testers (stage B)

- Google: the owner's account, the listing, the questions about data, and a closed test with at least 12 people for 14 days. Whoever leaves early does not count.
- Apple: TestFlight for a few people with iPhones.
- Find 12 people who really use Android and stay for two weeks. Friends and family are enough. We do not buy testers.

### Part M5: The stores (stage C)

1. Listing: texts, pictures of the app, category, age rating, support address. Drafts by Claude.
2. A login for the reviewers, with a test Page connected. Apple requires one, and the server must be running.
3. The answers about data must match the privacy policy and what the app really does.
4. The owner submits. After Google's test, its check usually takes seven days or less; it can take longer.
5. Release to a small share of people first, then to all.

## Together with the website

| Order | Website and server | App |
|---|---|---|
| 1 | Part 1: ready for the internet | M1: real phone, "Please update" |
| 2 | Part 2: GitHub | The branches are joined |
| 3 | Part 3: deleting accounts, legal pages | M1: the screens for them |
| 4 | Part 4: online | M2 names, then M3: the owner's phone |
| 5 | Part 5: tests and access | M4: the 14 days begin |
| 6 | Part 6: Meta's review | M4 goes on; M5 after Meta's yes |

## Costs, besides those of the website

| | Price | When |
|---|---|---|
| Google Play | **$25, once** | Stage B |
| Apple | **$99 a year** | Stage A on an iPhone, otherwise stage B |
| Building the apps (Expo) | $0 | Up to 15 Android and 15 iPhone builds a month. The next plan costs $19 a month |
| Sending small repairs (Expo) | $0 | Up to 1,000 people a month who use the app |
| Notifications on the phone, if wanted later | $0 | |
| **First year, Android only** | **$25** | |
| **First year, both** | **$124** | |

Google does not accept prepaid cards. Its fee is not returned if the proof of identity fails.

## Decisions for the owner

| | Question | Suggestion |
|---|---|---|
| 1 | Android and iPhone together? | **Android first.** $25 instead of $124, and the 14 days begin sooner. The iPhone follows from the same code |
| 2 | Account as a person or as a business? | As a business, if one is registered; the same question as in web part 6. Google's rule of 12 testers is written for personal accounts, and Apple shows the business instead of the owner's own name. Apple then also wants a D-U-N-S number, a website and an email under its address |
| 3 | Notifications on the phone, such as "your post failed"? | After the launch. Today they appear in the app's bell only |
| 4 | Is the app free? | Yes, for now. **Before charging for anything, the stores' payment rules must be read.** Apple can demand its own payment system and a share |
| 5 | Small repairs without the stores? | Yes, for faults only. New functions go through the stores |

## What only the owner can do

Open and pay the Google and Apple accounts, prove identity, choose the name and identifier, invite the testers, press "Submit". Claude prepares every text, picture and answer, and says exactly what to click. Claude never enters passwords, card or identity numbers.

## Risks

- **Meta says no or takes long.** Stages A and B work without Meta's review. The public release waits.
- **Fewer than 12 testers stay.** The 14 days do not count. Invite about 20.
- **Apple finds the app does too little without an account.** Apps may demand a login if their work needs one. The reviewers' note explains this.
- **The server changes and old apps break.** From the first release on, the server must keep understanding older apps. "Please update" is the last resort.
- **An app cannot be taken back** like a website. Therefore small shares first.

## Not verified

- Whether "Sorowave" or "PostInPlace" is a registered trademark somewhere.
- Whether a business account at Google is free of the 12 testers: the official page speaks of personal accounts only and names no exceptions.
- How long Apple's review takes, and which documents Google and Apple want from Nigeria.
- The full text of Apple's rules. The parts about deleting accounts and payments were read as a summary.

## Sources

Google: [closed test](https://support.google.com/googleplay/android-developer/answer/14151465), [deleting accounts](https://support.google.com/googleplay/android-developer/answer/13327111), [registration](https://support.google.com/googleplay/android-developer/answer/6112435), [Android level](https://support.google.com/googleplay/android-developer/answer/11926878). Apple: [membership](https://developer.apple.com/programs/whats-included/), [enrolment](https://developer.apple.com/programs/enroll/), [current requirements](https://developer.apple.com/news/upcoming-requirements/), [review rules](https://developer.apple.com/app-store/review/guidelines/). Expo: [prices](https://expo.dev/pricing), [notifications](https://docs.expo.dev/push-notifications/overview/).
