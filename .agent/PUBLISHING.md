# Publishing

How a post gets from "scheduled" to a known result. Code: `backend/src/services/publishing/`,
`PublicationService.ts`, `publication-orchestrator.service.ts`, `publication-recovery.service.ts`,
`queues/scheduled-publishing.queue.ts`. Timings: `backend/src/config/publishing.ts`.

## The guarantee

**A post is not sent again while its outcome is unknown.** This is not exactly-once delivery.
Meta's publishing calls accept no idempotency key, so when an answer is lost, nobody can always
tell whether the post exists. In that case the user decides.

## Who decides what

- **MongoDB** is the source of truth: what to publish, when, and what happened.
- **Redis/BullMQ** only wakes a worker. A job is a pointer and can be lost, repeated or late without harm.
- **BullMQ does not retry** publishing jobs. Retries are planned in MongoDB.

## Path of a post

```text
Browser ─ PATCH /content/:id/schedule ─► MongoDB transaction: post + one publication per platform
                                             │ then, if Redis answers
                                             ▼
                                      BullMQ job (a pointer) ◄── recovery, every 30 s, adds missing jobs
                                             ▼
Worker: claim ─► lease + heartbeat ─► prepare ─► save submittedAt ─► call Meta
                                                                       │
        published ◄── confirmed ───────────────────────────────────────┤
        queued    ◄── certainly not published, may work later ─────────┤
        failed    ◄── certainly not published, will not work ──────────┤
        checking  ◄── unclear ─► ask Meta 3 times ─► published / queued / needs_review
```

## States

| Publication | Meaning | Ways out |
|---|---|---|
| `pending` | Waiting for its time | `queued`, `publishing`, `failed` |
| `queued` | Due now, or waiting for an automatic retry | `publishing`, `pending`, `failed`, `published`¹ |
| `publishing` | A worker owns it, or its outcome is being checked | `published`, `queued`, `failed`, `needs_review` |
| `needs_review` | Meta could not confirm the outcome | `published`, `failed` |
| `failed` | Certainly not published | `pending`, `queued`, by rescheduling |
| `published` | Done | none |

¹ Only when Meta's confirmation arrives late.

`PUBLICATION_TRANSITIONS` in `state.ts` is the rule; a test lists every allowed change. Each write
also names the status it expects, so a stale process cannot overwrite a newer one.

**A post's status** follows from its publications. The first that applies: publishing, needs review,
queued, scheduled, failed, published. With none, it is a draft. One platform published and the other
failed therefore shows as Failed, with the result per platform on the post's page.

**Moving** (`PATCH /content/:id/time`) gives the waiting publications a new operation at another time, through the same
transaction as scheduling. It is refused unless the post still waits for the time the user saw and no part of it is
`queued` or `publishing`. Rescheduling (`/schedule`) can also change accounts, and drops platforms that are left out.

**Cancelling** (`POST /content/:id/unschedule`) removes the publications that are `pending` or `queued`. If none
remain, the post is a draft again. A worker claiming one at the same moment conflicts with the transaction, so it is
either sent or cancelled, never both.

**Deleting** removes the post, its media, publications and jobs. It is refused while any publication is
`publishing`, `needs_review` or `published`.

**Checks.** `checkPost` in `contracts/post-checks.ts` decides whether a post fits a platform. The publish window shows
it, scheduling enforces it inside its transaction, and the worker applies it once more before sending. Only certain
problems stop a post; doubtful ones are warnings.

**Instagram copy.** If an image has one, Instagram is checked against it and is sent it. Facebook always gets the original.

**Locks.** Only drafts and failed posts can be changed. From scheduling on, caption and media are locked, so what was
checked is what is sent. Changing media writes to the post in the same transaction, so it cannot slip in while the post
is being scheduled.

## Identity and ownership

| Field | Purpose |
|---|---|
| `operationId` | One request to publish. The same through all retries and checks; new when the user reschedules. An old job finds a different ID and does nothing |
| `leaseOwner` | New for every claim. Every later write must match it |
| `leaseExpiresAt` | 2 minutes, renewed every 30 seconds while working |
| `submittedAt` | Saved **just before** the call that makes the post public |
| `PublicationAttempt` | One record per try, with its outcome and Meta's codes |

Taking a publication is one atomic MongoDB update, so only one worker can win. Just before sending,
the worker must still hold an unexpired lease; otherwise it stops.

**Several servers** can share one database and one Redis; every post is still sent once. They must run the same
version: an older one ignores what it does not know. It would send a Reel (`asReel`) as a normal video.

## After a crash or an unclear answer

A recovery pass runs at startup and every 30 seconds.

| Found | Action |
|---|---|
| Lease expired, `submittedAt` empty | Nothing was sent. Queue it again |
| Lease expired, `submittedAt` set | It may be public. Ask Meta first |
| Meta confirms it is public | `published` |
| Meta confirms it is not | Queue it again, or `failed` if the media cannot be used |
| Meta cannot say | Check after 30 seconds, 2 and 5 minutes, then `needs_review` |

**Instagram** reports the state of a container. `PUBLISHED` settles it. `FINISHED` may only mean that a slow
publication does not show yet, so recent posts are searched too, and "not published" is believed only at the last
check. A retry uses the same container.

**Facebook** has no such answer. Recent Page posts are searched for the same text, posted after we sent it, and not
belonging to another publication. Exactly one match counts as proof. No match proves nothing. A photo
without a caption cannot be recognised.

**A video on Facebook.** Facebook answers with an ID while it still prepares the video. The ID is saved at once in
`providerContainerId`, also if the lease was lost, and the post stays `publishing`. The recovery pass asks for the state
of exactly that video: ready is `published`, refused is `failed`. Until then it is asked again for about 40 minutes
(`videoCheckDelaysMs`), and then the user decides. It is never sent again meanwhile. When it is ready, the post in the
feed is looked up by its text, because comments and numbers belong to that post; without a text the video's ID is kept.
If the answer with the ID was lost, the same rule holds as for texts: search by text, never send again.

**A Reel on Facebook** takes three calls: get an ID, let Facebook load the file, publish. Only the last can make it
public, so `submittedAt` is saved just before it. The ID is saved right after the first call, in `providerContainerId`.
So the outcome can always be asked about, also without a text, and also if the answer to the last call was lost.

- Published means that the publishing phase is complete. "Ready" only means that the video can be watched.
- A later attempt continues with the same ID if Facebook has the file. If the file did not arrive, a new ID is used;
  the old one was never published.
- The same waiting as for a video applies: about 40 minutes, then the user decides.
- The file goes through `rupload.facebook.com`. Its refusals have no known numbers and are tried again, because nothing
  is public yet.

**A video on Instagram** is a Reel. The container is made and asked like that of an image. A problem that Instagram calls
passing gets a new container.

## Queue recovery

The same pass takes everything due within 10 minutes, compares it with the queue, and creates missing
jobs. The job ID comes from the operation and the attempt number, so a repeat is ignored but a
retry is not. Posts more than **1 hour** late become `failed` with `SCHEDULE_MISSED`; they are never
published without asking. Requests wait at most about 2 seconds for Redis.

## Notifications

`settledAt` is saved in the same write as `published`, `failed` or `needs_review`, and removed when a post is
scheduled again. The bell depends on it: a new way to end a post must set it too. `publishedAt` cannot be used,
because a post confirmed late is dated before the moment the app knew.

## Errors

| Meta's answer | Meaning | Action |
|---|---|---|
| HTTP 429, or codes 4, 17, 32, 341, 613, 80001, 80002 | Limit | Retry, not sooner than Meta asks |
| Codes 102, 190, or HTTP 401 | Token | Fail, mark the account expired |
| Codes 10, 200–299, or HTTP 403 | Permission | Fail |
| Subcode 2207051, code 368 | Spam or policy block | Fail |
| Subcode 2207042 | Daily Instagram limit | Fail, suggest tomorrow |
| Code 506 | Repeats the previous post | Fail |
| Subcode 2207050 | Restricted Instagram account | Fail |
| Subcodes 2207004, 2207005, 2207009, 2207026, 2207052 | File too large, wrong format or shape, or unreachable | Fail, say which |
| Codes 389, 6000, and 1363022 to 1363129 as code or subcode | Facebook's problems with a video | Fail, say which |
| Loading the file of a Reel failed | Nothing is public yet | Retry with a new Reel |
| Container failed with 2207001, 2207003, 2207020, 2207032, 2207053 (videos) | Passing | Retry with a new container |
| Other 4xx | Invalid request | Fail |
| 5xx, 408, codes 1, 2, −1, −2, timeout, lost connection | **Before** the final call: temporary | Retry |
| The same | **During** the final call: unclear | Check, never repeat |

The limit check comes before the others, because Meta often reports limits as HTTP 400 or 403.

Retries: 5 attempts at most. Waits grow 1, 2, 4 and 8 minutes, shortened by up to half at random.
If Meta asks for more than 6 hours, the post fails instead.

## Other background jobs

Comment and insight jobs that fail for good are kept in the dead-letter queue and can be retried. Publishing jobs are
not: MongoDB records their failures.

## Security

Every query is limited to the workspace. Publishing calls carry `appsecret_proof`. Tokens, Meta's error text and
signatures are never logged or returned.

## Remaining risk of a duplicate

- Instagram takes more than about 7 minutes to show a post after an unclear answer. The retry uses the same container;
  Meta does not document what happens then.

- A process frozen for longer than its lease, between its last check and the network call. For Facebook the
  post then goes to review, not out again. For Instagram, the same container could be published by both; Meta does not
  document what happens then.
- The user answers "It was not published" when it was, and reschedules.
- Someone posts the same text by hand at the same moment. It is then taken for ours, and ours may be missing.
