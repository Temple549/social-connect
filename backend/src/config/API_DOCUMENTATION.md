# API Documentation

Social Connect provides a RESTful API for managing social media content, accounts, and campaigns.

## Base URL

- **Development:** `http://localhost:5000/api/v1`
- **Production:** `https://api.socialconnect.com/api/v1`

## Interactive Documentation

Visit **`/api-docs`** for interactive Swagger UI documentation:
- **Development:** http://localhost:5000/api-docs
- Download OpenAPI spec: http://localhost:5000/api-docs.json

## Authentication

All protected endpoints require a JWT bearer token in the Authorization header:

```http
Authorization: Bearer <your-jwt-token>
```

Obtain a token by registering or logging in at `/auth/register` or `/auth/login`.

**Token expiration:** 10 minutes (refresh mechanism planned for V2)

## Response Format

Every success has a `data` property. Lists that can grow also have `pagination`.

```json
{ "data": { "id": "507f1f77bcf86cd799439013" } }
```

```json
{
  "data": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

- **Dates** are ISO 8601 in UTC, for example `2026-12-01T10:00:00.000Z`.
- **Missing values** are `null` and never left out. A missing metric is `null`, not `0`.
- **`id`** is always our own ID. Meta's IDs have other names, such as `platformAccountId`, and are for display only.

## Pagination

Send `?page=1&limit=20`. The default limit is 20 and the maximum is 100. These endpoints are paginated: content, comments, metrics, campaigns, and the two job lists.

Opening page 1 of the comments reads them from Meta; other pages come from what was stored. `total` counts top-level comments, without replies.

## Error Response Format

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed.",
    "data": { "fields": { "email": "Invalid email address." } }
  }
}
```

`data` is optional.

| Code | HTTP status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | The request is not valid; field messages are in `data.fields`. Also used when Meta rejects a request |
| `AUTHENTICATION_ERROR` | 401 | Wrong credentials, or a missing, invalid or expired token |
| `AUTHORIZATION_ERROR` | 403 | Not allowed |
| `TENANT_ISOLATION_VIOLATION` | 403 | Cross-workspace access denied |
| `NOT_FOUND` | 404, 410 | Does not exist in this workspace, or has expired |
| `CONFLICT` | 409 | Not possible in the current state |
| `PAYLOAD_TOO_LARGE` | 413 | The upload or body is too large |
| `RATE_LIMIT_EXCEEDED` | 429 | Wait `data.retryAfter` seconds |
| `INTERNAL_SERVER_ERROR` | 500 | Unexpected failure |
| `EXTERNAL_SERVICE_ERROR` | 502 | Meta or another outside service failed |
| `SERVICE_UNAVAILABLE` | 503 | Job queues are unhealthy |

Text from Meta is never passed on.

## Rate Limiting

- **Register and login:** 5 failed attempts per 15 minutes
- **Password reset:** 5 requests per 15 minutes
- **OAuth:** 30 requests per 15 minutes for each user
- **Uploads:** 20 per 10 minutes

## Publishing

```http
PATCH /api/v1/content/507f1f77bcf86cd799439013/schedule

{
  "scheduledAt": "now",
  "targets": [{ "platform": "facebook", "socialAccountId": "507f1f77bcf86cd799439015" }]
}
```

`scheduledAt` is `"now"` or a future time with a time zone. It is always required, so a missing value can never publish by accident. The response means the post was **queued**, not published; read `GET /content/:contentId/publications` for the outcome on each platform.

## Validation Rules

### Email
- Must be valid email format
- Automatically trimmed and lowercased

### Password
- Minimum 8 characters
- Maximum 128 characters
- No specific complexity requirements (V1)

### Content Caption
- Maximum 2200 characters (Instagram limit)
- Automatically trimmed
- Optional field

### Scheduled Time
- `"now"`, or ISO 8601 with a time zone and in the future
- Example: `2026-10-01T12:00:00.000Z`

### Media Upload
- **Max file size:** 10MB
- **Allowed types:**
  - Images: JPEG, PNG, GIF, WebP
  - Videos: MP4, WebM, MOV (Note: Facebook video publishing not yet implemented)
- Magic byte validation enforced (file extension alone not trusted)
- Accepted for storage is not the same as publishable: Facebook takes one JPEG, PNG or GIF; Instagram takes one JPEG. Scheduling explains the rest

### ObjectId Validation
- All IDs must be valid MongoDB ObjectIds (24-character hexadecimal)
- Invalid IDs return `400 Bad Request` with `VALIDATION_ERROR`

## Multi-Tenancy

Social Connect is a **multi-tenant** application where workspaces provide data isolation:

- Each user belongs to one workspace (created during registration)
- All resources (content, media, accounts, campaigns) are scoped to workspaces
- Cross-workspace access is **strictly forbidden** and logged as security violations
- The authenticated workspace is derived from the JWT token, **never from request body**

**Security guarantee:** Users can only access resources within their own workspace.

## Social Account Connection

### Meta OAuth Flow

1. **Initiate OAuth:** `GET /api/v1/social-accounts/meta/connect`
   - Returns redirect URL to Facebook/Instagram authorization
   - State parameter includes CSRF protection

2. **OAuth Callback:** `GET /api/v1/social-accounts/meta/callback?code=...&state=...`
   - Validates state and exchanges code for access token
   - Discovers connected Facebook Pages and Instagram accounts
   - User selects which accounts to connect

3. **Account Selection:** `POST /api/v1/social-accounts/meta/select`
   - Persists selected accounts with encrypted tokens
   - Returns list of connected accounts

### Connected Account Status

```http
GET /api/v1/social-accounts/status
Authorization: Bearer <token>
```

**Response:**
```json
[
  {
    "id": "507f1f77bcf86cd799439015",
    "platform": "facebook",
    "accountName": "My Company Page",
    "status": "connected",
    "expiresAt": "2026-12-30T00:00:00.000Z"
  },
  {
    "id": "507f1f77bcf86cd799439016",
    "platform": "instagram",
    "accountName": "@mycompany",
    "status": "connected",
    "expiresAt": "2026-12-30T00:00:00.000Z"
  }
]
```

## Supported Platforms

| Platform | Publishing | Comments | Insights | Campaigns |
|----------|------------|----------|----------|-----------|
| Facebook | ✅ Text + 1 image | ✅ Read/Reply | ✅ | ✅ |
| Instagram | ✅ 1 JPEG image | ✅ Read/Reply | ✅ | ❌ |
| Twitter/X | ❌ Planned V2 | ❌ | ❌ | ❌ |
| LinkedIn | ❌ Planned V2 | ❌ | ❌ | ❌ |

**Note:** Facebook video publishing deferred pending resumable upload implementation.

## Webhooks

Not yet implemented. Planned for V2:
- Real-time comment notifications
- Publication status updates
- Token expiry warnings

## SDK / Client Libraries

Not yet available. API can be consumed directly via HTTP.

**Planned:**
- JavaScript/TypeScript SDK
- Python SDK

## Changelog & Versioning

Current version: **v1**

API follows semantic versioning. Breaking changes will result in a new major version (`/api/v2`).

See `CHANGELOG.md` for detailed implementation history.

## Support

For issues, questions, or feature requests:
- GitHub Issues: (repository URL)
- Email: support@socialconnect.com
- Documentation: https://docs.socialconnect.com

## Security

- **Report security vulnerabilities:** security@socialconnect.com
- Do not include sensitive tokens or credentials in issue reports
- See `SECURITY_AUDIT.md` for completed security review
