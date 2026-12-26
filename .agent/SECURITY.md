# Security Requirements

## Authentication
- Passwords are hashed with bcrypt.
- Password hashes are never returned.
- A new password has at most 72 bytes: bcrypt ignores the rest. Older, longer ones still work.
- Changing a password needs the current one and ends all other logins; this browser gets a new secret.
- Email addresses of users do not belong in the log.

## Uploads
- The browser gets a signature for one new file only. Its name, `overwrite=false` and the allowed formats are signed.
- What the browser says about a video is not believed. The server reads the file at Cloudinary itself.
- JWT contains only necessary identity claims.
- JWT access secret remains server-side.
- Access tokens last 10 minutes and live only in the page's memory. Never put them, or anything about the login, in localStorage or sessionStorage.
- What keeps a user signed in is a cookie that scripts cannot read. The server stores only its hash and decides when it ends.
- Never answer a protected request before the access token was checked: clients repeat requests refused with 401.

## Multi-tenancy
- Workspace is the primary tenant boundary.
- Never authorize a resource only by MongoDB _id when it is tenant-scoped.
- Use _id + authenticated workspace in tenant-scoped queries.
- Never trust client workspaceId for authorization.

## Social credentials
- Never expose Meta access tokens to the frontend unnecessarily.
- Never put provider tokens in JWT.
- Never log provider tokens.
- Handle token expiry, revocation, and disconnect explicitly.
- Re-authentication replaces stored provider credentials only within the same
	workspace/platform/account identity.

## Cloudinary
- API secret is server-only.
- Validate upload size and MIME type before upload.
- Validate uploaded buffer signatures against the declared MIME type before upload.
- Treat client MIME values as hints, not absolute proof of file contents.
- Clean up orphaned Cloudinary assets when MongoDB persistence fails.

## Input
- Use runtime validation.
- Prefer Zod as the project-wide validation layer once introduced.
- Do not rely on TypeScript assertions as runtime validation.

## External providers
- Treat provider responses as untrusted.
- Never expose raw provider secrets/errors to clients.

## Public server
- With `NODE_ENV=production` the server checks its settings first (`config/production-settings.ts`) and names what is wrong, never a value.
- `TRUSTED_PROXIES` must be the real number of proxies. Too high lets visitors invent their address and escape the limits; too low makes all visitors one.
- Limits: `middleware/rate-limit.middleware.ts`. Every limit needs its own name. Emails are stored as a hash.
- `/api-docs` exists only outside production.
- Reports by email hold no addresses, tokens or IDs. What is logged with `log.error` can end up there, so its message must not contain such things.
