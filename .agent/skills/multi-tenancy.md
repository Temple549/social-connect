# Multi-Tenancy Skill

For every tenant resource:

1. Authenticate user.
2. Derive workspace from authenticated user/server context.
3. Do not trust workspaceId from request body.
4. Query by resource identifier AND authenticated workspace where appropriate.
5. Verify related documents belong to the same workspace.
6. Test a cross-workspace access attempt.

Examples:
- Content query: _id + workspace
- Media query: content + workspace
- Publication: content + workspace + social account workspace consistency
