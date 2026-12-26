# Centralized Error Model

This directory contains the centralized error model for Social Connect backend.

## Overview

All application errors extend `AppError`, which provides:
- **Consistent error codes** for client-side handling
- **Proper HTTP status mapping** (400, 401, 403, 404, 409, 429, 502, etc.)
- **Structured error data** for additional context
- **Operational vs programming error distinction** for logging
- **Security-safe messages** in production (via error-handler middleware)

## Available Error Classes

### `AppError`
Base class for all application errors. Extend this for custom error types.

```typescript
new AppError(message, code, status, isOperational, data)
```

### `ValidationError` (400)
Input validation failures. Use with Zod validation errors.

```typescript
throw new ValidationError('Invalid input', { fields: { email: 'Invalid format' } });
```

### `AuthenticationError` (401)
Authentication failures (invalid credentials, missing token, etc.).

```typescript
throw new AuthenticationError('Invalid email or password.');
```

### `AuthorizationError` (403)
Authorization failures (insufficient permissions, inactive account, etc.).

```typescript
throw new AuthorizationError('You do not have permission to access this resource.');
```

### `NotFoundError` (404)
Resource not found errors.

```typescript
throw new NotFoundError('Content not found.', 'Content');
```

### `ConflictError` (409)
Resource conflicts (duplicate email, state conflicts, etc.).

```typescript
throw new ConflictError('An account with that email already exists.');
```

### `TenantIsolationError` (403)
**Critical security error** - cross-workspace access attempts.
Marked as `isOperational: false` for security monitoring.

```typescript
throw new TenantIsolationError(); // Uses default message
```

### `ExternalServiceError` (502)
Third-party API failures. **Never exposes raw provider errors**.

```typescript
throw new ExternalServiceError('Meta API temporarily unavailable.', 'meta');
```

### `RateLimitError` (429)
Rate limit exceeded errors.

```typescript
throw new RateLimitError('Too many requests.', 60); // retryAfter in seconds
```

## Usage Pattern

### In Services
```typescript
import { NotFoundError, TenantIsolationError } from '../errors';

export async function getContent(id: string, workspaceId: string) {
  const content = await Content.findOne({ _id: id, workspace: workspaceId });
  
  if (!content) {
    throw new NotFoundError('Content not found.', 'Content');
  }
  
  return content;
}
```

### In Controllers
```typescript
export async function getContentController(req: Request, res: Response, next: NextFunction) {
  try {
    const content = await getContent(req.params.id, req.workspaceId);
    res.json(content);
  } catch (error) {
    next(error); // Error handler middleware takes care of response
  }
}
```

### Error Response Format

All errors are transformed into this JSON structure by the error-handler middleware:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed.",
    "data": {
      "fields": {
        "email": "Invalid email address."
      }
    }
  }
}
```

## Error Handler Middleware

Located at `src/middleware/error-handler.middleware.ts`, this middleware:
1. Logs errors appropriately (full in dev, structured in prod)
2. Converts `AppError` instances to JSON responses
3. Sanitizes 500 errors in production to prevent information leakage
4. Preserves error codes and structured data

## Security Considerations

- **Production sanitization**: 500 errors show generic message in production
- **Tenant isolation errors**: Marked as non-operational for security monitoring
- **External service errors**: Never expose raw provider errors or API details
- **Validation errors**: Safe to expose field-level errors to clients
- **Authentication errors**: Use generic messages to prevent enumeration

## Testing

See `src/tests/centralized-errors.test.ts` for comprehensive error tests.
