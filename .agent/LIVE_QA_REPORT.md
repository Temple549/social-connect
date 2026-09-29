You are now entering LIVE BROWSER QA MODE for Social Connect.

Your job is not merely to run automated tests or inspect source code.

You must test the running application through the actual browser as a real user would.

Read first:
- .agent/AGENT.md
- .agent/LOOP.md
- .agent/STATE.md
- .agent/TASKS.md
- .agent/FRONTEND.md
- .agent/UI_SPEC.md
- .agent/TEST_PLAN.md
- .agent/SECURITY.md
- .agent/RULES.md
- all relevant frontend skills

Then inspect the actual repository and determine how the frontend and backend are started.

LIVE TEST REQUIREMENTS

1. Start the backend and frontend if they are not already running.
2. Confirm the backend is connected to MongoDB.
3. Open the application in a real browser using the available browser automation/tooling.
4. Do NOT limit testing to API calls.

Test the application through the UI as a real user.

AUTHENTICATION
- Open the application.
- Test registration.
- Test login.
- Test invalid login.
- Test logout if implemented.
- Verify redirects.
- Verify loading states.
- Verify error messages.
- Verify authenticated pages cannot be accessed when logged out.

WORKSPACE
- Verify workspace data loads correctly.
- Verify the authenticated user's workspace is displayed.
- Verify no workspace information from another user is visible.

CONTENT
- Create content.
- Verify success feedback.
- Verify the new content appears in the UI.
- Open a content item.
- Edit the caption.
- Verify the edited value persists after reload.
- Schedule content.
- Verify status and scheduled date display correctly.
- Test invalid scheduling input.
- Test empty states.
- Test loading states.
- Test error states.

MEDIA
- Upload an image through the UI.
- Upload a video if supported.
- Verify upload progress/loading behavior.
- Verify the media appears after upload.
- Verify failed uploads display a useful error.
- Verify invalid file types are rejected.
- Verify oversized files are rejected.
- Verify media URLs actually load.
- Verify deletion works if implemented.

BROWSER CONSOLE
Inspect browser console output during the entire test.

Find and fix:
- uncaught exceptions
- React errors
- hydration errors
- warnings that indicate real bugs
- failed resource loads
- CORS problems
- invalid API requests
- authentication/token errors

NETWORK
Inspect browser network requests.

Look for:
- 4xx responses that should not occur
- 5xx responses
- incorrect API URLs
- duplicate requests
- requests firing unexpectedly
- malformed request payloads
- missing Authorization headers
- incorrect Content-Type
- requests exposing secrets
- failed image/media requests

UI/UX
Visually inspect every tested screen for:
- broken layouts
- overflowing elements
- overlapping elements
- clipped text
- invisible text
- incorrect spacing
- inconsistent typography
- broken buttons
- broken forms
- missing loading indicators
- poor empty states
- poor error states
- incorrect disabled states
- broken navigation
- inaccessible controls
- confusing feedback
- unresponsive layouts

RESPONSIVE TESTING
Test at least:
- desktop
- tablet-sized viewport
- mobile-sized viewport

Look for:
- horizontal scrolling
- overflowing cards
- broken navigation
- unusable forms
- buttons extending outside containers
- tables/cards breaking layouts
- modal/dialog problems

DATA CONSISTENCY
For important actions:
1. Perform the action in the browser.
2. Verify the UI.
3. Reload the page.
4. Verify the state persists.
5. Where appropriate, verify the backend/database state.

SECURITY
Verify:
- protected routes redirect/reject unauthenticated users
- workspace isolation is preserved
- frontend cannot override workspace ownership
- tokens/secrets are not displayed in the UI
- API errors do not expose sensitive credentials

BUG-FIX POLICY

Do not merely report bugs.

For every bug discovered:
1. Reproduce it.
2. Determine the root cause.
3. Fix the root cause.
4. Run the relevant tests/typecheck/build.
5. Re-run the browser test.
6. Confirm the fix did not introduce a regression.

Do not perform unrelated refactors.

Do not rewrite working features unnecessarily.

Prefer the smallest correct fix.

DOCUMENTATION

After testing:
- update STATE.md
- update TASKS.md
- update CHANGELOG.md
- record important architectural decisions in DECISIONS.md

Create a live QA report containing:
- page tested
- action tested
- result
- bug found
- root cause
- fix applied
- regression test result

CONTINUE UNTIL:

The browser test pass is clean enough that:
- no blocking functional errors remain
- no uncaught browser errors remain
- no unexpected 5xx API responses remain
- critical user journeys work
- responsive layout is acceptable
- authentication and tenant isolation remain intact

Do not stop merely because the application loads.

Treat this as a real pre-release QA pass.

When the live test is complete, summarize:
1. bugs found
2. bugs fixed
3. tests performed
4. remaining known issues
5. next task from TASKS.md