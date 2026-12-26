# R6 — Plan for the launch

- Date: 2026-12-26
- Status: **Part 1 is done ([R6.1_REPORT.md](R6.1_REPORT.md)). Parts 2 to 6 wait for the owner's approval, one by one. Nothing is bought or online.**
- Prices and rules were read on 2026-12-26; sources at the end.

## Goal

Sorowave runs on the internet under its own address, day and night, without the owner's computer. First for the owner, then for other businesses.

## Name and address

The product is called **Sorowave** since 2026-12-26. Website, emails and mobile app say so.

The owner chose **sorowave.com** and will buy it. **It is not bought yet, so nothing uses it.** From then on:

| For | Address |
|---|---|
| Website | `https://sorowave.com`; `www.sorowave.com` leads there |
| API, also for the mobile app | `https://api.sorowave.com` |
| Return from Meta | `https://api.sorowave.com/api/v1/social-accounts/meta/callback` |
| Emails | `Sorowave <hello@sorowave.com>` |
| Terms, privacy, deletion | `https://sorowave.com/terms`, `/privacy`, `/data-deletion` (part 3) |

To check in part 4: whether the web host can serve the address without a prefix. If not, the website becomes `https://app.sorowave.com`, and `sorowave.com` leads there.

What changes in the Meta app stands in [META_SETUP.md](META_SETUP.md), section 8.

## Two stages

| | Stage 1: online for the owner | Stage 2: open for everybody |
|---|---|---|
| Who can connect accounts | The owner and people added to the Meta app by hand | Any business |
| Meta demands | Live mode: terms, icon, contact address, category | Also Business Verification and App Review for each permission |
| Waiting for others | Hardly any | Meta decides, and can refuse |
| Parts | 1 to 4 | 5 and 6 |

Stage 1 comes first. Meta's reviewers must be able to use the app online, so stage 2 needs it anyway.

**Development mode.** The Meta app was in Development mode when it was connected. Meta says that what is created in this mode is visible only to people with a role in the app. So posts made so far may be invisible to followers. The owner can check with somebody else's phone. Live mode ends this and is part of stage 1.

## Parts

Each part gets its own specification, tests and approval.

### Part 1 — Ready for the internet (on this computer, no cost)

| Work | Why |
|---|---|
| Count sign-in attempts in Redis, by the visitor's real address | Behind a web host all visitors look like one; limits are forgotten at each restart (M7) |
| Refuse to start with missing or sample settings in production | A forgotten setting must not show up days later |
| Hide the technical API pages; remove leftover test addresses | Not for the public |
| Orderly stop during an update | A post being sent is finished or checked, never lost |
| Report errors to the owner | Nobody watches a log |
| Build and test both Docker images as one system with https | They were never run (C5) |
| Icon for the browser tab and a logo (M9) | Also required by Meta |

### Part 2 — GitHub

Join the branches, push the newest work, run the automatic checks for the first time, bring `main` up to date.

**The mobile app's branch `claude/mobile-app-expansion-42659a` is part of it** (owner, 2026-12-26). The online server must
contain `backend/src/mobile/`, or nobody can sign in to the app. To check when joining:

- `/api/v1/mobile/...` answers on the finished image, and `mobile.test` runs with all other tests.
- `mobile.routes.ts` changes from `authRateLimiter` to `signInRateLimiters` for signing in and `newAccountRateLimiter`
  for new accounts. Until then new accounts from the app are not limited. Then the old name is removed.

The repository is public today; making it private is the owner's decision.

### Part 3 — Accounts, rights and legal pages

- Delete one's account with all posts, files, tokens and numbers. Disconnecting removes tokens already.
- Meta's address for deletion requests, with a page that shows the state of a request.
- Privacy policy and terms of use: drafts by Claude. **They are no legal advice; the owner should have them checked before stage 2.**
- One workspace per owner is enforced by the database (M2).

### Part 4 — Put it online

- The server is the joined version from part 2, with `backend/src/mobile/`. Signing in with the mobile app is one of the real checks.
- Website and API under the one main address `sorowave.com`, as above. The sign-in cookie needs that.
- The live app takes over the present database, so accounts and posts stay. The owner's computer gets its own, separate database.
- A second Meta app for trying things out, because a live one no longer accepts `localhost`.
- Emails from the own address. This also finishes password reset, confirmation, and later problem emails.
- Backup, and a restore that was really tried.
- Real checks after going online: signing in, connecting, one scheduled post that goes out while the owner's computer is off.

### Part 5 — Tests and access for all people

Rewrite the browser tests for the main journey (H9), check use with keyboard and screen reader, iPhone, Safari, Firefox. A short handbook for problems.

### Part 6 — Open for everybody

1. The owner verifies the business at Meta.
2. A film for every permission, showing its use in the app. There are 11: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `pages_read_user_content`, `read_insights`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, `instagram_manage_insights`, `ads_read`.
3. A test login for the reviewers, and the submission by the owner.
4. Once a year Meta asks for a data check.

Suggestion: leave `ads_read` out of the first review. The ads page was never tried with a real account, and what cannot be tested is refused.

## Where it runs

It needs a server that never sleeps, because scheduled posts go out from it.

| | A. Railway (recommended) | B. Render | C. An own server |
|---|---|---|---|
| Price | $5 a month with $5 of use included, then by use | Fixed: 2 × $7 and $10 for Redis = $24 | About €6 and up |
| Upkeep | None | None | Updates and security are the owner's job |
| Note | Our estimate is $5 to $10. In part 1 server, website and Redis used about 125 MB of memory together | Predictable | Prices rose twice in 2026 |

The Docker images run at each of them, so moving later is possible.

## Costs

| | Stage 1, a month | Remark |
|---|---|---|
| Server (Railway) | $5 to $10 | Estimate, to be checked after some days |
| Web address (.com) | about $1 | About $11 a year |
| Database (Atlas) | $0, or $8 to $30 | Free: 0.5 GB, no regular backup. Flex: daily backups, the last 8 days |
| Emails (Resend) | $0 | Up to 100 a day and 3,000 a month |
| Pictures and videos (Cloudinary) | $0 | 25 credits a month. **The next plan costs $99**, or $89 a month if paid yearly |
| **Together** | **about $6 to $11, or $14 to $41 with Flex** | |

Start with the free database and a daily backup of our own; change to Flex before other businesses join. Videos use up Cloudinary's credits fastest. Before stage 2 the app should delete files some time after publishing.

The app stores for the mobile app cost extra and belong to its own plan.

## Decisions for the owner

| | Question | Suggestion |
|---|---|---|
| 1 | Who uses it first? | Only the owner, then everybody |
| 2 | Where does it run? | Railway |
| 3 | Which web address? | **Decided: sorowave.com.** To be bought before part 4, better soon, because anybody can take it until then |
| 4 | Is there a registered business? | Needed only for part 6. Meta's list of documents must be checked then |
| 5 | GitHub repository private? | Yes |

## What only the owner can do

Create the accounts at Railway and the seller of the web address, pay, enter passwords and keys, change the mode of the Meta app, verify the business, submit the review. Claude prepares each step and says exactly what to click.

## Risks

- Meta can refuse a permission. Stage 1 works without the review.
- Two servers with different versions on one database can send a Reel as a video. In part 4 the live app gets the database for itself.
- The server bill depends on use. A limit is set at Railway if it offers one.

## Not verified

Whether "Sorowave" is a registered trademark somewhere; whether Meta accepts a Nigerian business name registration; how long the review takes; whether Railway's Hobby plan allows two own addresses; whether Meta makes older posts public with Live mode in every case.

## Sources

[Railway](https://docs.railway.com/pricing/plans), [Render](https://render.com/pricing), [Hetzner](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/), [Atlas Flex](https://www.mongodb.com/docs/atlas/billing/atlas-flex-costs/), [Flex backups](https://www.mongodb.com/docs/atlas/backup/cloud-backup/flex-cluster-backup/), [Atlas Free](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/), [Resend](https://resend.com/pricing), [Cloudinary](https://cloudinary.com/pricing), [.com prices](https://costgoat.com/compare/domains/com), Meta: [app modes](https://developers.facebook.com/documentation/development/build-and-test/app-modes), [settings for Live mode](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings), [App Review](https://developers.facebook.com/docs/app-review), [Business Verification](https://developers.facebook.com/documentation/development/release/business-verification), [permissions](https://developers.facebook.com/docs/permissions), [data deletion](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback), [Access Verification ended](https://developers.facebook.com/blog/post/2026/10/09/retiring-access-verification-for-tech-provider-apps).
