# Start the Frontend Loop

Read AGENT.md, LOOP.md, STATE.md, TASKS.md, FRONTEND.md, UI_SPEC.md, FRONTEND_PHASE.md, API_SPEC.md, SECURITY.md, DECISIONS.md, and the relevant frontend skills.

The current project phase is Frontend. Do not restart backend work.

First perform a repository audit only:
1. inspect the frontend directory/package.json
2. identify framework/version/router
3. identify styling/design system
4. identify state management
5. identify API client and environment conventions
6. identify auth/session implementation
7. identify existing routes/screens/components
8. run the frontend if possible
9. compare the actual implementation with FRONTEND.md and UI_SPEC.md
10. update STATE.md with factual findings

Then select the first satisfied [next] frontend task from TASKS.md and execute the normal loop.

Do not invent missing backend APIs. If a UI feature depends on an unresolved backend contract, mark the task blocked with evidence and move only to another task whose dependencies are satisfied.
