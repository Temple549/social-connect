# Feature Specification — R4 Comments, Analytics, Ads

- Phase: R4 (Gate G)
- Status: Approved
- Owner approval: chat, 2026-12-24 ("Approve R4"), for the scope in [ROADMAP.md](ROADMAP.md)

## Outcome

Users read and answer comments, and every number shown maps to a field Meta documents. What Meta does not report is shown as unavailable, never as zero.

## Problems found

| ID | Problem | Effect |
|---|---|---|
| R4-1 | `post_engagements` is not a Meta metric; Instagram's `engagement` and `impressions` are gone for new posts (H7) | One bad name makes Meta refuse the whole request, so no insight could load |
| R4-2 | Reactions arrive as an object and are discarded | Never shown |
| R4-3 | Facebook's comment field is `can_comment`, not `can_reply` | Reply is never offered |
| R4-4 | Instagram comments are read without asking for the author | Every name is missing |
| R4-5 | A comment without text (sticker, photo) fails to save | The whole list fails |
| R4-6 | Only the first page of comments is read; replies never; deleted comments stay | Incomplete list |
| R4-7 | If a reply was sent but saving it failed, the user sees an error | They reply twice |
| R4-8 | Comments are read every 15 minutes for ever, insights once; the cancel function uses wrong job IDs | Wasted calls, no history, failures after disconnecting |
| R4-9 | Every page view stores new readings; totals use only the latest 500 | Totals become wrong |
| R4-10 | After disconnecting and reconnecting, older posts point at an account that no longer exists | Their comments and insights stop |
| R4-11 | Ad spend is always shown in dollars | Wrong currency |
| R4-12 | Expired ad accounts look connected; disconnecting keeps the token | Confusing errors; a token kept for no reason |
| R4-13 | Only 100 campaigns are read | Incomplete list |
| R4-14 | The insights tabs disappear when Facebook has no data; screens open on Facebook even for Instagram-only posts | Instagram data unreachable |

## Metrics used (checked 2026-12-24)

| Platform | Meta's name | Shown as |
|---|---|---|
| Facebook | `post_media_view` | Views |
| Facebook | `post_total_media_view_unique` | Viewers |
| Facebook | `post_clicks` | Clicks |
| Facebook | `post_reactions_by_type_total` | Reactions (sum of all types) |
| Instagram | `views`, `viewers` | Views, Viewers |
| Instagram | `likes`, `comments`, `shares`, `saved` | Likes, Comments, Shares, Saves |
| Instagram | `total_interactions` | Interactions |

- Facebook returns Page and post insights only for Pages with 100 or more likes. Instagram data can be 48 hours late and missing data is left out.
- `viewers` was added on 2026-12-14 for all versions; Meta recommends it over `reach`.
- Only lifetime values are used. Seen live: Facebook adds a daily `post_total_media_view_unique` that was not asked for.
- If Meta refuses the combined request, each metric is asked for alone, so one retired name cannot hide the others.
- The two platforms count differently, so their numbers are never added together.

Sources on developers.facebook.com: `/docs/graph-api/reference/insights`, `/docs/platforminsights/page/deprecated-metrics`, `/documentation/instagram-platform/reference/instagram-media/insights`, `/documentation/instagram-platform/changelog`, `/docs/graph-api/reference/object/comments`, `/docs/graph-api/reference/comment`, the Instagram `ig-media/comments`, `ig-comment` and `ig-comment/replies` references, `/docs/marketing-api/reference/ad-account`.

## Design

- **Collection:** each published post has a next sync time in MongoDB. Every 5 minutes, due posts get a job for comments and one for insights: hourly on the first day, every 6 hours in the first week, daily until day 30, then never. Nothing is queued for an account that is not connected.
- **Comments:** opening the first page reads from Meta; later pages come from MongoDB. A comment missing from a complete read is marked deleted.
- **Replies:** the send is treated like publishing. If Meta does not confirm it, the user is told to look before trying again.
- **Readings:** at most one per metric, post and hour. Totals are calculated in MongoDB from the newest reading of each post.
- **Accounts:** publications remember Meta's account ID, so reconnecting restores access to old posts.

## Contract changes (additions only)

- `GET /analytics/summary`. Comments gain `replies`. Ad accounts and campaign insights gain `currency`, `null` if unknown.
- `POST_METRICS` lists the metrics above for both apps.

## Acceptance criteria

Each problem has a test against real MongoDB and Redis, with only Meta replaced by a stand-in that refuses unknown metrics, unknown comment fields and unsigned calls. No reply is sent to a real account without the owner's approval of the exact text.

## Out of scope

Hiding or deleting comments, account-level insights, charts over time, ad creation, Unified login.
