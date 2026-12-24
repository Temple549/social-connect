# Logging Configuration

Social Connect uses **Winston** for structured logging with automatic metadata sanitization.

## Log Levels

Ordered by priority (highest to lowest):

- **error** (0) - Error events that might still allow the app to continue
- **warn** (1) - Warning messages and operational errors
- **info** (2) - Informational messages (default in production)
- **http** (3) - HTTP request/response logs
- **debug** (4) - Detailed debug information (development only)

## Usage

```typescript
import { log } from '../config/logger';

// Basic logging
log.info('User registered successfully', { userId: user.id });
log.warn('Rate limit approaching', { ip: req.ip, count: 8 });
log.error('Database connection failed', { error: err.message });

// HTTP request logging (automatic via middleware)
log.http('GET /api/v1/content 200', { 
  duration: '45ms',
  userId: req.userId 
});

// Security events (tenant violations, auth failures)
log.security('Cross-workspace access attempt blocked', {
  userId: req.userId,
  requestedWorkspaceId: maliciousId,
  actualWorkspaceId: req.workspaceId
});

// Debug logging (development only)
log.debug('Query execution details', { 
  query: 'findOne',
  collection: 'users',
  duration: 12 
});
```

## Automatic Features

### 1. Metadata Sanitization
All sensitive fields are automatically redacted from logs:

```typescript
log.info('User authenticated', {
  email: 'user@example.com',
  password: 'supersecret',  // ← Becomes [REDACTED]
  token: 'jwt-token-here'   // ← Becomes [REDACTED]
});

// Logged as:
// { email: 'user@example.com', password: '[REDACTED]', token: '[REDACTED]' }
```

**Sanitized fields:**
- password, token, accessToken, refreshToken
- secret, apiKey, authorization, cookie
- JWT_ACCESS_SECRET, META_TOKEN_ENCRYPTION_KEY
- CLOUDINARY_API_SECRET, META_APP_SECRET

### 2. Request Logging Middleware
Automatically logs all HTTP requests with:
- Method, URL, status code, duration
- User agent, IP address
- Authenticated context (userId, workspaceId)
- Error codes and messages for 4xx/5xx responses

```
[http] GET /api/v1/content 200 { method: 'GET', duration: '45ms', userId: '...' }
[warn] POST /api/v1/auth/login 401 { errorCode: 'AUTHENTICATION_ERROR', errorMessage: 'Invalid credentials' }
```

### 3. Error Handler Integration
The error handler automatically logs:
- **Operational errors** (warn level) - Expected errors like validation failures
- **Non-operational errors** (security level) - Programming errors, tenant violations
- Full stack traces in development
- Sanitized messages in production

## Log Formats

### Development (Human-Readable)
```
2026-09-30 14:23:15 [info]: User registered successfully { userId: '123', workspaceId: '456' }
2026-09-30 14:23:16 [warn]: Rate limit approaching { ip: '127.0.0.1', count: 8 }
```

### Production (Structured JSON)
```json
{
  "timestamp": "2026-09-30 14:23:15",
  "level": "info",
  "message": "User registered successfully",
  "userId": "123",
  "workspaceId": "456"
}
```

## Security Logging

Use `log.security()` for security-sensitive events that should be monitored:

```typescript
// Tenant isolation violations
if (resource.workspace !== req.workspaceId) {
  log.security('Cross-workspace access denied', {
    userId: req.userId,
    attemptedWorkspaceId: resource.workspace,
    authorizedWorkspaceId: req.workspaceId,
    resourceType: 'Content',
    resourceId: resource._id
  });
  throw new TenantIsolationError();
}

// Failed authentication attempts
log.security('Multiple failed login attempts', {
  email: loginData.email,
  ip: req.ip,
  attemptCount: 5
});

// Suspicious activity
log.security('Token validation failed', {
  reason: 'Invalid signature',
  ip: req.ip
});
```

## Best Practices

### DO:
✅ Log business events and errors  
✅ Include relevant context (userId, workspaceId, resourceId)  
✅ Use appropriate log levels (error for failures, info for success, debug for details)  
✅ Log security events with `log.security()`  
✅ Structure metadata as objects for better querying  

### DON'T:
❌ Log sensitive data (passwords, tokens, secrets) - auto-sanitized but avoid manually  
❌ Log raw provider responses (may contain tokens)  
❌ Log complete request bodies (may contain sensitive data)  
❌ Over-log in hot code paths (use debug level)  
❌ Log file contents or large payloads  

## Environment Configuration

**Development:**
- Log level: `debug` (shows everything)
- Format: Colorized, human-readable
- Output: Console (stdout/stderr)

**Production:**
- Log level: `info` (operational events only)
- Format: Structured JSON
- Output: Console (can be shipped to log aggregation services)

## Future Enhancements

Planned for production scaling:

1. **File transports** - Write logs to rotating files
2. **External log aggregation** - Ship to DataDog, CloudWatch, or ELK
3. **Performance metrics** - Response times, database query durations
4. **Alert triggers** - Automated alerts for error spikes or security events
5. **Request ID tracing** - Track requests across services

## Testing

Logs are visible during test runs. To suppress logs during tests:

```typescript
// In test setup
logger.transports.forEach(transport => transport.silent = true);
```

## Log Rotation (Future)

When file logging is added:

```typescript
new winston.transports.DailyRotateFile({
  filename: 'logs/social-connect-%DATE%.log',
  datePattern: 'YYYY-MM-DD',
  maxFiles: '30d', // Keep 30 days
  maxSize: '20m'   // Rotate at 20MB
});
```
