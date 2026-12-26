# Architecture / Product Decisions

## Accepted

### JWT access-token-only for initial V1
Refresh tokens are deferred until a later security hardening phase.

### Workspace is the tenant boundary
All tenant resources are scoped to the authenticated workspace.

### One workspace per user in V1
The user owns one workspace. Membership/roles can evolve later.

### Content and Publication are separate
One Content can produce multiple platform Publications with independent outcomes.

### Cloudinary stores actual media
MongoDB stores Media metadata and Cloudinary references.

### Upload validation uses magic bytes in V1
V1 validates uploaded buffers against the declared MIME type using file signatures
before sending them to Cloudinary. The accepted media categories remain the
existing JPEG, PNG, WebP, GIF, MP4, WebM, and QuickTime types. Codec/container
probing is deferred because it would add deployment dependencies.

### Facebook + Instagram are V1 platforms
Other social platforms are future work.

### Meta connection uses Facebook Login for Business
The V1 connection flow uses the server-side authorization-code flow to discover
Facebook Pages and Page-backed Instagram Business or Creator accounts. Scope
requests remain capability-specific; Facebook publishing permissions are not
assumed during connection and must be verified in the publishing phase.

### Ordinary disconnect is local only
Disconnecting a SocialAccount removes that workspace's local account record and
encrypted Page access token. It does not call Meta's user-wide permission revoke
endpoint, so disconnecting one account cannot unexpectedly affect other linked
accounts.

### Re-authentication replaces the existing account token
Reconnecting the same provider account in the same workspace upserts the existing
SocialAccount identity, replacing its encrypted Page access token and expiry and
restoring `connected` status. This supports re-authentication without requiring
an intervening disconnect.

### Publishing uses provider-specific workflows
Facebook publishing and Instagram publishing remain separate provider workflows.
Facebook posts use the Page feed/media endpoints, while Instagram uses container
creation, status polling, and media publication. Publication records remain
independent per platform.

### Facebook V1 publishing defers video (superseded on 2026-12-25 by R5.11)
Facebook V1 supports caption-only Page posts and one-image Page posts. Video is
deferred because Meta's resumable upload flow requires a retained user access
token that is not part of the current SocialAccount credential model.

### Shared content with platform-specific publication records
Do not create separate Content objects for Facebook and Instagram by default.

### Server derives tenant identity
The frontend must not be trusted to choose the workspace used for authorization.

### Scheduled publishing uses explicit targets
Scheduling requires explicit Facebook and/or Instagram SocialAccount targets in
the schedule request. The server verifies each target belongs to the
authenticated workspace and creates one pending Publication per target before
the scheduled worker executes it. The system does not publish to all currently
connected accounts because that would make a scheduled action change behavior
when accounts are connected later; it also does not infer targets from a
client-supplied platform alone.

### Scheduled publication retry policy (replaced on 2026-12-23 by "Unknown outcomes are checked, never repeated")
Scheduled Publications receive at most three total provider attempts. Only
transient provider responses represented by HTTP 408 or 429 statuses are
retried, using delays of one minute, five minutes, and fifteen minutes. Provider
validation/rejection failures are terminal. A 5xx response or malformed provider
response has an unknown remote outcome and is recorded as
`PROVIDER_OUTCOME_UNKNOWN` without retrying, because the current provider
adapters do not have a supported idempotency key or post-recovery lookup.
Attempt metadata and retry timing remain server-side.

### Comments are synchronized child records
Comments are stored as tenant-scoped records linked to Content, Publication,
and SocialAccount. The provider comment ID is unique within a workspace and
platform, allowing repeated synchronization to upsert rather than duplicate
records. Replies are separate Comment records linked by parentComment. Only
sanitized public author fields and message text are stored; raw provider
payloads and credentials are excluded.

### Insights use normalized metric snapshots
Insights are retrieved only for tenant-owned published Publications and stored
as normalized numeric Metric snapshots. Provider metric names are selected from
explicit allowlists because Meta requires named metrics and deprecates some
Page metrics by Graph API version. Missing provider data is omitted rather than
represented as fabricated zero values; raw responses and credentials are not
stored.

### Ads monitoring is read-only and ad-account scoped
V1 Ads monitoring reads existing Meta campaigns and bounded performance
snapshots only. It does not create or mutate campaigns. Ad data is scoped by
workspace and explicit ad-account identity; it cannot be inferred from a Page
or Instagram SocialAccount because Marketing API access requires an ad-account
authorization contract and `ads_read` permission.

### Meta ad-account authorization requires separate OAuth flow
The initial approach of combining `ads_read` with social publishing permissions
was rejected by Meta's Facebook Login. Ad account authorization must use a
separate dedicated advertising OAuth flow that requests `ads_read` independently.
Ad accounts are stored in a separate AdAccount model rather than reusing
SocialAccount, preserving clear separation between publishing credentials and Ads
monitoring credentials. Migration of existing Meta connections is deferred; users
must complete a future dedicated advertising authorization flow to enable Ads
monitoring.

### Frontend stack: Next.js 15 + TypeScript + Tailwind CSS
The frontend is built with Next.js 15 (App Router), TypeScript, and Tailwind CSS
for styling. This stack provides server-side rendering, type safety, modern React
patterns, and utility-first CSS. React Query handles API state management and
caching. Radix UI provides accessible component primitives.

### REA governs this repository (2026-12-23, owner approved)
The REA Agent Kit was written for a fresh rebuild and forbids touching this
repository. The owner chose to continue the existing application with the REA
method instead, superseding kit decision D-001. `.agent/` stays the source of
truth, with REA's loop, gates and templates in `.agent/rea/`. Work stops for
approval after each roadmap milestone. The existing `frontend/` and `backend/`
layout and read-only Ads monitoring are kept.

### Job data is workspace-scoped; system metrics need an operator (2026-12-23)
Job lists, details, dead-letter data and retries are limited to the caller's
workspace. System-wide queue metrics are limited to user IDs in
`OPERATOR_USER_IDS`, empty by default. V1 has no administrator role, so an
environment setting avoids inventing one.

### Mongoose 9 (2026-12-23, owner approved)
The critical SRV validation advisory in the MongoDB driver has no fix for
Mongoose 8. Tests pass against MongoDB 7; the upgrade has not been exercised
against the hosted Atlas database.

### One API contract in Zod, copied to the frontend (2026-12-23, R1)
`backend/src/contracts/` defines every endpoint. The frontend uses a generated copy
instead of a shared package, because the two apps have separate Docker builds and
deployments and a monorepo would be a larger change. CI fails when the copy differs.

### Publish now is an explicit value (2026-12-23, R1)
`scheduledAt: "now"` publishes as soon as possible. Treating a missing time as "now"
was rejected because a client bug could then publish by accident.

### The person who starts a Meta connection must finish it (2026-12-23, R2)
Facebook's return only redirects to the frontend; the signed-in user then completes
the connection. Completing it in the redirect would let someone else's link place a
victim's Pages in an attacker's workspace.

### Meta calls are signed without a timestamp (2026-12-23, R2, owner approved)
Meta refuses `appsecret_time` when it is even seconds in the future, which broke a real
connection. Meta also documents a proof over the token alone. It does not expire, but
it is useless without the token it belongs to.

### Unknown outcomes are checked, never repeated (2026-12-23, R2.2, owner approved)
Replaces the earlier retry policy. Retries go from 3 to 5 attempts with jitter, only for posts that were
certainly not published. HTTP 408 on the final call no longer retries: a timeout does not say
whether the post exists. An outcome Meta cannot confirm goes to the user. Exactly-once delivery is not
claimed, because Meta offers no idempotency key.

### MongoDB is the source of truth for publishing (2026-12-23, R2.2)
Queue jobs are pointers that can be rebuilt. This replaced the unused database poller
(`ScheduledContentWorker`), which was removed.

### Posts more than an hour late are not published automatically (2026-12-23, R2.2)
After a long outage, a late post may no longer make sense. It fails and the user can reschedule it.

### Cancelling removes only what was not sent (2026-12-24, R3)
Waiting publications are deleted, so an old job finds nothing to do. Published, failed and unclear ones keep
their result.

### Posts that are or may be public cannot be deleted here (2026-12-23, R2.2)
Deleting only our record would suggest that the real post is gone.


### Facebook and Instagram numbers are never added together (2026-12-24, R4)
Meta defines views, viewers and engagement differently on each platform. Screens show them
apart, and a number Meta does not report is "Not available", not zero.

### Comments and insights are collected for 30 days (2026-12-24, R4)
Hourly on the first day, every 6 hours in the first week, then daily. This replaces reading
comments every 15 minutes for ever, which would exhaust Meta's limits. Opening a post still
reads it at once.

### Only posts that fit can be scheduled (2026-12-24, R5.1, owner approved)
Checks come before scheduling instead of failing at publishing time. PNG images are not converted
for Instagram; the user is asked for a JPEG. Converting was offered and not chosen.

### Scheduled posts are locked (2026-12-24, R5.1, owner approved)
Text and media can change only after the schedule is cancelled, so what was checked is what is sent.

### Images are fitted in the browser, as a copy (2026-12-24, R5.2, owner approved)
The user crops, or adds white borders, and sees exactly what is sent. The original is kept and used
for Facebook. Cloudinary transformations were not used because they are untested here and could
differ from the preview. The copy is a JPEG, so a PNG can reach Instagram when the user asks for it;
nothing is converted without asking.

### One time zone for the whole workspace (2026-12-25, R5.3, owner approved)
Every time is shown and chosen in the workspace's zone, not the device's, and the zone is named wherever
a time is chosen. This replaces the device's zone asked for in UI_SPEC.md. The browser's zone is proposed,
never assumed. Changing the zone moves no post. A time that a clock change skips is refused; of two
equal times the first is used, and the user is told.

### Moving a post is its own request (2026-12-25, R5.3)
Scheduling accepts drafts, so using it for moving would let an old page publish a cancelled post.
Moving names the time it expects and never starts anything that is not waiting. Dragging only opens
the same window as the button; nothing changes until Save (owner approved).

### Logins are kept by a protected cookie (2026-12-25, R5.4, owner approved)
A cookie that scripts cannot read renews the 10-minute access token. "Keep me signed in" is off at first
because some users share computers: without it the login ends with the browser, after 12 hours at most; with
it after 30 days, or 7 unused. The app and the API must therefore share a main domain.

### A login is not replaced when it is used (2026-12-25, R5.4)
Replacing it at every renewal can reveal a stolen one, but signs honest people out when two tabs renew
together or an answer is lost. Scripts cannot read the cookie, so the gain is small. A new password ends
older logins because each one carries a fingerprint of the password it was made with.

### Notifications have no list of their own (2026-12-25, R5.5)
They are read from posts and accounts, so they cannot miss an event, repeat it, or outlive a problem that was
solved. The publishing code only records when a result was reached (`settledAt`), in the write that records the
result. Emails would be made from the same lines.

### Connected accounts are checked daily (2026-12-25, R5.5, owner approved)
Meta does not tell apps when access ends. The check only reads. No answer from Meta changes nothing.

### Pictures are judged by their content (2026-12-25, R5.6, owner approved)
Formats that cannot be published, and photos over 10 MB, become a JPEG in the browser, and the user sees the
result first. PNG and GIF stay as they are: PNG is still not converted for Instagram without asking. The server
keeps refusing files whose content does not match their type.

### The home page shows no comparison of weeks (2026-12-25, R5.8, owner approved)
Meta gives totals per post, and an earlier reading to compare with is often missing. Numbers are shown per post and
platform, never added up. A comparison would first need a daily record.

### When a comment has no answer (2026-12-25, R5.8, owner approved)
A visitor wrote it, it can be answered, its account is connected, its post is at most 30 days old, and none of its
replies is ours. Ours are replies sent with the app, those with the Page's ID on Facebook, and those with the
account's username on Instagram, where authors have another kind of ID than accounts.

### The email address cannot be changed yet (2026-12-25, R5.9, owner approved)
A safe change needs a link sent to the new address, and Resend refuses that without a verified domain. Without the
link, a typing mistake would lock people out. When it is added, a confirmation link must belong to one address.

### A new password gives this browser a new secret (2026-12-25, R5.9)
Changing the password ends all other logins. The login of this browser goes on, but with another secret, so that a
stolen copy ends too. If the answer is lost, this browser has to sign in again, which is the safe side.

### Colours of both modes are in one file (2026-12-25, R5.10)
Pages keep the normal Tailwind classes. `frontend/theme/colors.ts` gives each class a light and a dark value, by what
it colours. Do not write `dark:` classes in pages: they are easy to forget. A class missing in that file fails a test.

### Videos go straight from the browser to Cloudinary (2026-12-25, R5.11, owner approved)
They would fill the memory of the server. The server signs one upload, and afterwards reads size, length and formats from
the file itself with a small reader that the browser uses too (`contracts/mp4.ts`). Cloudinary's documents do not say which
facts about a video its API returns, so the app does not depend on them.

### A video on Facebook is a normal Page video, sent by its address (2026-12-25, R5.11, owner approved)
It needs no key of the user and fits every length and shape. Reels on Facebook can be added later.

### The index of a video is moved to the front in the browser (2026-12-25, R5.11)
Instagram's documents ask for it, and phones write it at the end. Converting at Cloudinary would cost credits and time.
Picture and sound stay byte for byte the same.

### Videos on Facebook can be Reels, chosen per post (2026-12-26, R5.12, owner approved)
A normal video stays the default, because it fits every shape and length. In June 2025 Meta announced that all videos on
Facebook will become Reels; its developer pages do not say whether that includes videos sent by apps. If the real test
shows that it does, the choice can be removed again.

### Limits per address and email (2026-12-26, R6.1)
Mobile networks put thousands of people behind one address. Five wrong passwords therefore block one account from one
address, and only fifty block the address.

### Problems are reported by our own emails, without an outside service (2026-12-26, R6.1)
It needs no further account and sends no data elsewhere. It cannot report that the whole server is gone; a watcher from
outside does that in part 4.

### https belongs to the system (2026-12-26, R6.1)
`docker-compose.yml` includes the proxy, because the app refuses to be public without https. Developing still works
without it.

### The product is called Sorowave (2026-12-26, owner)
"Social Connect" is taken on Google Play. What people read changes; what only programs see stays, because renaming the
Cloudinary folder, cookies or browser storage would lose pictures, logins and settings.
