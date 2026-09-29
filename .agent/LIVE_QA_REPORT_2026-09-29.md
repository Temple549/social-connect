# Live Browser QA Report - 2026-09-29

## Environment
- Frontend: `http://localhost:3000`
- API: `http://localhost:5000`; health route returned `Social Connect API is running`.
- MongoDB: connected successfully during backend startup.
- Frontend and backend environment files were present; secret values were not printed.

## Browser Results

| Area | Actions | Result |
| --- | --- | --- |
| Landing | Opened at desktop and mobile sizes; checked primary CTA and horizontal overflow | Pass; no fake content/account/comment counts remain; no horizontal overflow |
| Authentication | Registered a synthetic account/workspace, submitted invalid login, logged out, opened protected route, logged in | Pass; workspace displayed, invalid credentials showed a safe message, logout cleared the session, protected route redirected to login |
| Content | Created a draft, edited its caption, reloaded detail page | Pass; updated caption persisted |
| Media | Uploaded a valid synthetic GIF, checked the Cloudinary thumbnail, tested unsupported type and >10 MB inputs, deleted media | Pass after fixes; upload persisted and rendered; invalid inputs were rejected; temporary media asset was deleted |
| Accounts | Opened connected accounts page | Pass; Facebook and Instagram shown as disconnected |
| Scheduling/publishing | Opened schedule/publish action without connected accounts | Pass; UI explained that an account must be connected; provider publishing not attempted |
| Comments | Opened comments page with no published content | Pass; clear empty state |
| Analytics and Ads | Opened both pages with no connected provider data | Pass; pages rendered without browser exceptions |
| Responsive | Checked desktop, tablet, and mobile widths; scrolled mobile navigation and opened Comments | Pass; no page-level horizontal overflow and mobile links were reachable |

## Bugs Found And Fixed

1. Media upload submitted multipart field `media` while the API accepts `file`, causing `500 Unexpected file field`. Updated the frontend field name; a browser upload then persisted successfully.
2. Cloudinary media thumbnails failed when routed through the Next remote image optimizer. Marked the remote thumbnail unoptimized; the app rendered the uploaded image at its delivered dimensions.
3. The landing preview showed hard-coded counts (`12`, `2`, `8`) as if they were live workspace data. Removed the fabricated counts and updated the descriptions.
4. Dashboard navigation was hidden on mobile with no replacement. Added a scrollable mobile navigation row and verified its links in the browser.

## Verification
- Backend tests: 97 passed, 0 failed.
- Backend production TypeScript build: passed.
- Frontend production build, lint, and TypeScript validation: passed.
- Browser page errors: none observed during the tested journeys. Invalid-login 401 was expected and rendered as a user-facing error.
- A first frontend build ran while the dev server was active and collided in `.next`; it passed after stopping the dev server and rerunning sequentially. The dev server was restarted afterward.

## Remaining Limitations
- Meta OAuth, Facebook/Instagram publishing, and provider-sourced analytics/ads were not tested because no social provider account is connected. The UI correctly blocks publishing in this state.
- Video upload and browser-based cross-workspace isolation were not exercised. Backend tenant-isolation coverage remains in the passing test suite.
- The synthetic QA user, workspace, and content draft remain in the configured database. The temporary Cloudinary media asset was deleted.
