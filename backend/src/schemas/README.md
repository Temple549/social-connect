# Validation Schemas

This directory contains Zod validation schemas for request validation.

## Overview

We use [Zod](https://zod.dev/) for runtime type-safe validation of:
- Request bodies
- Query parameters  
- Route parameters

Zod provides:
- **Runtime validation** with TypeScript type inference
- **Automatic type safety** - TypeScript types derived from schemas
- **Rich error messages** with field-level detail
- **Transformation** (trim, lowercase, etc.) before validation
- **Custom validation** with `.refine()` for business rules

## Usage

### 1. Define Schema

```typescript
// src/schemas/auth.schema.ts
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8),
});

export type LoginInput = z.infer<typeof loginSchema>;
```

### 2. Apply Validation Middleware

```typescript
// src/routes/auth.routes.ts
import { validateBody } from '../middleware/validation.middleware';
import { loginSchema } from '../schemas/auth.schema';

router.post('/login', validateBody(loginSchema), loginController);
```

### 3. Use Typed Input in Controller

```typescript
// src/controllers/auth.controller.ts
import { LoginInput } from '../schemas/auth.schema';

export async function loginController(req: Request, res: Response, next: NextFunction) {
  try {
    // req.body is now validated and typed as LoginInput
    const loginData = req.body as LoginInput;
    const result = await login(loginData);
    res.json(result);
  } catch (error) {
    next(error);
  }
}
```

## Validation Middleware

Located at `src/middleware/validation.middleware.ts`:

### `validateBody(schema)`
Validates request body. Most common use case.

```typescript
router.post('/content', validateBody(createContentSchema), createContentController);
```

### `validateQuery(schema)`
Validates query parameters.

```typescript
router.get('/content', validateQuery(listQuerySchema), listContentController);
```

### `validateParams(schema)`
Validates route parameters.

```typescript
router.get('/content/:id', validateParams(contentIdSchema), getContentController);
```

## Error Handling

Validation failures throw `ValidationError` with field-level details:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed.",
    "data": {
      "fields": {
        "email": "Invalid email address.",
        "password": "Password must be at least 8 characters long."
      }
    }
  }
}
```

## Available Schemas

### `auth.schema.ts`
- `registerSchema` - User registration (email, password, firstName, lastName, workspaceName)
- `loginSchema` - User login (email, password)

### `content.schema.ts`
- `createContentSchema` - Create content (caption, scheduledFor, targetAccountIds)
- `updateContentSchema` - Update content (caption, scheduledFor, targetAccountIds, status)
- `contentIdParamSchema` - Content ID route parameter validation
- `mediaIdParamSchema` - Media ID route parameter validation

## Best Practices

### 1. Transform Before Validate
```typescript
z.string().trim().toLowerCase().email()
// Order: trim whitespace → lowercase → validate email format
```

### 2. Custom Business Rules
```typescript
.refine(
  (val) => new Date(val) > new Date(),
  { message: 'Scheduled time must be in the future.' }
)
```

### 3. Reusable Components
```typescript
const objectIdSchema = z.string().refine(
  (val) => Types.ObjectId.isValid(val),
  { message: 'Invalid ObjectId format.' }
);
```

### 4. Optional vs Required
```typescript
z.string().optional()         // Field can be undefined
z.string().nullable()         // Field can be null
z.string().optional().default('default') // Use default if undefined
```

### 5. Array Validation
```typescript
z.array(objectIdSchema)
  .min(1, { message: 'At least one item required.' })
  .max(10, { message: 'Maximum 10 items allowed.' })
```

## Security Benefits

1. **Input sanitization** - Trim, lowercase, length limits
2. **Type safety** - Runtime validation prevents type mismatches
3. **Injection prevention** - Validates format before database queries
4. **DoS prevention** - Length limits on strings and arrays
5. **Clear error messages** - Clients get actionable feedback

## Testing

Validation logic is tested in schema test files (e.g., `centralized-errors.test.ts`).

Test both:
- Valid inputs (including edge cases)
- Invalid inputs (wrong types, missing fields, invalid formats)
- Transformations (trim, lowercase, etc.)
