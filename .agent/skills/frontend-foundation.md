# Frontend Foundation Skill

Use when establishing or auditing the frontend architecture.

1. Inspect package.json and actual source before changing anything.
2. Preserve the existing framework/router unless a recorded decision changes it.
3. Establish one API client pattern.
4. Establish one auth/session pattern.
5. Establish reusable loading, empty, error, button, form, modal, and status UI.
6. Avoid duplicated fetch logic and page-specific styling systems.
7. Keep environment variables safe; only explicitly public values may reach browser code.
8. Run typecheck, lint, build, and focused tests after foundation changes.
