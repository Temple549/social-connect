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

## Error Response Format

All errors follow a consistent format:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "data": {
      "fields": {
        "fieldName": "Field-specific error message"
      }
    }
  }
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `VALIDATION_ERROR` | 400 | Request validation failed (includes field-level errors) |
| `AUTHENTICATION_ERROR` | 401 | Invalid or missing credentials |
| `AUTHORIZATION_ERROR` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `CONFLICT` | 409 | Resource conflict (duplicate, invalid state) |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `EXTERNAL_SERVICE_ERROR` | 502 | Third-party API failure |
| `INTERNAL_SERVER_ERROR` | 500 | Unexpected server error |
| `TENANT_ISOLATION_VIOLATION` | 403 | Cross-workspace access denied (security violation) |

## Rate Limiting

Rate limits are enforced on sensitive endpoints:

- **Auth endpoints** (`/auth/login`, `/auth/register`): 5 requests per 15 minutes
- **OAuth endpoints** (`/social-accounts/*`): 10 requests per 15 minutes
- **Upload endpoints** (`/content/:id/media`): 20 uploads per 10 minutes

When rate limited, you'll receive a `429` response with `retryAfter` seconds in the error data.

## Pagination

Currently not implemented. All list endpoints return all results.

**Planned for V2:**
- `?page=1&limit=20` query parameters
- `X-Total-Count` and `Link` headers

## Request/Response Examples

### Register a New User

```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "firstName": "John",
  "lastName": "Doe",
  "workspaceName": "My Company"
}
```

**Response (201 Created):**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "507f1f77bcf86cd799439011",
    "email": "user@example.com",
    "firstName": "John",
    "lastName": "Doe",
    "status": "active"
  },
  "workspace": {
    "id": "507f1f77bcf86cd799439012",
    "name": "My Company",
    "status": "active"
  }
}
```

### Login

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecurePass123!"
}
```

**Response (200 OK):** Same as registration response

### Create Content

```http
POST /api/v1/content
Authorization: Bearer <token>
Content-Type: application/json

{
  "caption": "Check out our new product launch! 🚀"
}
```

**Response (201 Created):**
```json
{
  "id": "507f1f77bcf86cd799439013",
  "workspace": "507f1f77bcf86cd799439012",
  "createdBy": "507f1f77bcf86cd799439011",
  "caption": "Check out our new product launch! 🚀",
  "status": "draft",
  "createdAt": "2026-09-30T14:23:15.000Z",
  "updatedAt": "2026-09-30T14:23:15.000Z"
}
```

### List Content

```http
GET /api/v1/content
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
[
  {
    "id": "507f1f77bcf86cd799439013",
    "workspace": "507f1f77bcf86cd799439012",
    "createdBy": "507f1f77bcf86cd799439011",
    "caption": "Check out our new product launch! 🚀",
    "status": "draft",
    "createdAt": "2026-09-30T14:23:15.000Z",
    "updatedAt": "2026-09-30T14:23:15.000Z"
  }
]
```

### Upload Media

```http
POST /api/v1/content/507f1f77bcf86cd799439013/media
Authorization: Bearer <token>
Content-Type: multipart/form-data

file=@image.jpg
```

**Response (201 Created):**
```json
{
  "id": "507f1f77bcf86cd799439014",
  "content": "507f1f77bcf86cd799439013",
  "workspace": "507f1f77bcf86cd799439012",
  "uploadedBy": "507f1f77bcf86cd799439011",
  "type": "image",
  "url": "https://res.cloudinary.com/social-connect/image/upload/v1234567890/abc123.jpg",
  "publicId": "abc123",
  "fileName": "image.jpg",
  "mimeType": "image/jpeg",
  "size": 2048576,
  "createdAt": "2026-09-30T14:24:00.000Z",
  "updatedAt": "2026-09-30T14:24:00.000Z"
}
```

### Schedule Content

```http
PATCH /api/v1/content/507f1f77bcf86cd799439013/schedule
Authorization: Bearer <token>
Content-Type: application/json

{
  "scheduledAt": "2026-10-01T12:00:00.000Z",
  "targets": [
    {
      "platform": "facebook",
      "socialAccountId": "507f1f77bcf86cd799439015"
    },
    {
      "platform": "instagram",
      "socialAccountId": "507f1f77bcf86cd799439016"
    }
  ]
}
```

**Response (200 OK):**
```json
{
  "id": "507f1f77bcf86cd799439013",
  "workspace": "507f1f77bcf86cd799439012",
  "createdBy": "507f1f77bcf86cd799439011",
  "caption": "Check out our new product launch! 🚀",
  "status": "scheduled",
  "scheduledAt": "2026-10-01T12:00:00.000Z",
  "createdAt": "2026-09-30T14:23:15.000Z",
  "updatedAt": "2026-09-30T14:25:00.000Z"
}
```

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
- Must be ISO 8601 format
- Must be in the future
- Example: `2026-10-01T12:00:00.000Z`

### Media Upload
- **Max file size:** 10MB
- **Allowed types:**
  - Images: JPEG, PNG, GIF, WebP
  - Videos: MP4, MOV, AVI (Note: Facebook video publishing not yet implemented)
- Magic byte validation enforced (file extension alone not trusted)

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
