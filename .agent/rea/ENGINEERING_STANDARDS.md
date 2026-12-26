<!-- Copied from the REA Agent Kit on 2026-12-23. The kit assumes a fresh rebuild; here it governs this existing repository. See "REA governs this repository" in ../DECISIONS.md for what differs. -->

# Engineering Standards

## TypeScript
- Enable strict TypeScript settings.
- Avoid `any`; use `unknown` at untrusted boundaries and narrow it.
- Do not suppress type errors with `@ts-ignore` or broad casts to make builds pass. If an exception is unavoidable, explain and scope it.
- Keep domain types distinct from persistence documents and HTTP DTOs.
- Use explicit return types for public service boundaries where they improve clarity.

## API design
- Version the API from the beginning (for example `/api/v1`).
- Validate params, query, and body with schemas.
- Use consistent success/error response contracts and appropriate HTTP status codes.
- Do not expose stack traces, raw database errors, tokens, or provider secrets.
- Add pagination and bounded limits to collection endpoints.
- Make state-changing endpoints safe against duplicate submissions where appropriate.
- Document endpoints, auth requirements, validation, and error cases in OpenAPI.

## Backend structure
- Keep route handlers thin.
- Separate transport, application/use-case, domain, and infrastructure responsibilities.
- Keep Mongoose models out of frontend and domain logic.
- Use dependency injection or explicit composition at application boundaries; avoid service-locator sprawl.
- Centralize error mapping and request correlation IDs.
- Avoid circular dependencies and giant “god” services.

## Frontend
- Use accessible semantic HTML and labelled controls.
- Model loading, empty, success, error, and disabled states explicitly.
- Avoid duplicating business rules that must be authoritative on the server.
- Keep server/client component boundaries deliberate.
- Do not expose secrets in `NEXT_PUBLIC_*` variables.
- Use optimistic updates only when rollback and failure feedback are implemented.
- Ensure responsive behavior and keyboard navigation.

## Database
- Define schemas, validation, indexes, and timestamps intentionally.
- Use `workspaceId` scoping for workspace-owned data.
- Do not trust client-provided owner IDs.
- Avoid unbounded arrays and uncontrolled document growth.
- Use explicit projections to avoid returning sensitive fields.
- Review index changes against query patterns and migration/recovery implications.

## Security
- Hash passwords using a modern password hashing algorithm such as Argon2id or bcrypt with an appropriate work factor.
- Use secure, HTTP-only, SameSite cookies for browser sessions where compatible with the deployment topology; define CSRF protections for cookie-authenticated state changes.
- Rate-limit authentication, OAuth initiation/callback, upload, and expensive endpoints.
- Implement password reset with short-lived, single-use, hashed tokens.
- Enforce file upload size/type limits and inspect actual file content where feasible; do not trust extensions or client MIME declarations alone.
- Restrict CORS to known origins.
- Apply security headers and safe error handling.
- Keep dependencies current and review vulnerability reports.
- Define secret rotation and key recovery procedures before production.

## Observability
- Use structured logs with request/job correlation IDs.
- Redact secrets and sensitive personal data.
- Track job queue depth, job age, publish outcomes, provider rate limits, API latency, and error rates.
- Add health/readiness checks that distinguish process health from dependency health.
- Do not log full social provider payloads by default.

## Code review
- Review the complete diff, not just the changed function.
- Check for authorization gaps, unhandled async failures, race conditions, duplicate side effects, missing indexes, and unsafe logs.
- Prefer focused changes and explain non-obvious decisions.
- Do not leave dead code, debug output, placeholder success paths, fake API responses in production paths, or TODOs that conceal missing functionality.
