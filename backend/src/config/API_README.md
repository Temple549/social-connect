# API Documentation Setup

Social Connect uses **OpenAPI 3.0** (Swagger) for API documentation with automatic schema generation from Zod validation schemas.

## Overview

- **Swagger UI:** Interactive API explorer at `/api-docs`
- **OpenAPI Spec:** JSON specification at `/api-docs.json`
- **Schema Source:** Auto-generated from Zod validation schemas
- **Examples:** Comprehensive request/response examples

## Accessing Documentation

### Development
Visit **http://localhost:5000/api-docs** after starting the server.

### Production
Visit **https://api.socialconnect.com/api-docs**

## Architecture

### 1. Zod Schemas → OpenAPI Schemas

Validation schemas defined in `src/schemas/` are automatically converted to OpenAPI-compatible JSON schemas using `zod-to-json-schema`:

```typescript
// schemas/auth.schema.ts
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

// config/swagger.ts
const loginJsonSchema = zodToJsonSchema(loginSchema, 'LoginInput');
```

### 2. JSDoc Comments → Endpoint Documentation

Route files use JSDoc comments with OpenAPI annotations:

```typescript
/**
 * @openapi
 * /auth/login:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Login with email and password
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginInput'
 *     responses:
 *       200:
 *         description: Login successful
 */
router.post('/login', validateBody(loginSchema), loginController);
```

### 3. Error Model → Response Documentation

Centralized error responses documented in `components/responses`:

```yaml
UnauthorizedError:
  description: Authentication failed
  content:
    application/json:
      schema:
        $ref: '#/components/schemas/Error'
```

## File Structure

```
src/
├── config/
│   ├── swagger.ts              # OpenAPI configuration
│   ├── API_DOCUMENTATION.md    # Comprehensive API guide
│   └── API_README.md           # This file
├── schemas/
│   ├── auth.schema.ts          # Auth validation schemas
│   └── content.schema.ts       # Content validation schemas
└── routes/
    ├── auth.routes.ts          # Auth endpoints with JSDoc
    └── content.routes.ts       # Content endpoints with JSDoc
```

## Adding Documentation for New Endpoints

### Step 1: Create Zod Schema

```typescript
// src/schemas/user.schema.ts
import { z } from 'zod';

export const updateUserSchema = z.object({
  firstName: z.string().trim().min(1).optional(),
  lastName: z.string().trim().min(1).optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
```

### Step 2: Add Schema to Swagger Config

```typescript
// src/config/swagger.ts
import { updateUserSchema } from '../schemas/user.schema';

const updateUserJsonSchema = zodToJsonSchema(updateUserSchema, 'UpdateUserInput');

// Add to components.schemas
schemas: {
  UpdateUserInput: updateUserJsonSchema.definitions?.UpdateUserInput || {},
  // ... other schemas
}
```

### Step 3: Add JSDoc to Route

```typescript
// src/routes/user.routes.ts
/**
 * @openapi
 * /users/me:
 *   patch:
 *     tags:
 *       - Users
 *     summary: Update current user profile
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateUserInput'
 *     responses:
 *       200:
 *         description: User updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
router.patch('/me', authenticate, validateBody(updateUserSchema), updateUserController);
```

### Step 4: Restart Server

Changes are loaded when the server starts. Restart to see updates in Swagger UI.

## Available Components

### Security Schemes

- **bearerAuth:** JWT token authentication

### Response Templates

All error responses have reusable templates:

- `UnauthorizedError` (401)
- `ForbiddenError` (403)
- `NotFoundError` (404)
- `ValidationError` (400)
- `ConflictError` (409)
- `RateLimitError` (429)
- `InternalServerError` (500)

**Usage in JSDoc:**
```yaml
responses:
  401:
    $ref: '#/components/responses/UnauthorizedError'
```

### Schema Templates

Common response schemas:

- `Error` - Standard error format
- `AuthResponse` - Login/register response
- `Content` - Content resource
- `Media` - Media resource

## OpenAPI Extensions

### Security

Protected endpoints require JWT:

```yaml
security:
  - bearerAuth: []
```

### Tags

Organize endpoints by feature:

- Authentication
- Content
- Media
- Social Accounts
- Comments
- Analytics
- Campaigns

### Examples

Add request/response examples:

```yaml
content:
  application/json:
    example:
      email: user@example.com
      password: SecurePass123!
```

## Best Practices

### DO:
✅ Document all public endpoints  
✅ Use Zod schemas as the source of truth  
✅ Include example requests/responses  
✅ Document error cases  
✅ Group endpoints with tags  
✅ Use `$ref` for reusable components  

### DON'T:
❌ Duplicate schema definitions (use Zod)  
❌ Document internal-only endpoints  
❌ Include sensitive data in examples  
❌ Skip error response documentation  
❌ Forget to restart after changes  

## Swagger UI Customization

Current customizations in `server.ts`:

```typescript
swaggerUi.setup(swaggerSpec, {
  customCss: '.swagger-ui .topbar { display: none }', // Hide Swagger logo
  customSiteTitle: 'Social Connect API Documentation',
});
```

## Exporting OpenAPI Spec

### JSON Format

```bash
curl http://localhost:5000/api-docs.json > openapi.json
```

### YAML Format

Use a converter like `swagger-cli`:

```bash
npm install -g swagger-cli
swagger-cli bundle openapi.json -o openapi.yaml -t yaml
```

## Testing with Swagger UI

1. Visit `/api-docs`
2. Click "Authorize" button
3. Enter JWT token: `Bearer <your-token>`
4. Test endpoints directly from the UI

## Client Code Generation

Generate client SDKs from the OpenAPI spec:

```bash
# Install OpenAPI Generator
npm install -g @openapitools/openapi-generator-cli

# Generate TypeScript client
openapi-generator-cli generate \
  -i http://localhost:5000/api-docs.json \
  -g typescript-fetch \
  -o ./generated-client

# Generate Python client
openapi-generator-cli generate \
  -i http://localhost:5000/api-docs.json \
  -g python \
  -o ./python-client
```

## Validation

Validate OpenAPI spec for errors:

```bash
npx @apidevtools/swagger-cli validate http://localhost:5000/api-docs.json
```

## Future Enhancements

Planned improvements:

1. **Postman Collection Export** - Auto-generate Postman collections
2. **AsyncAPI** - Document websocket/webhook events
3. **Code Examples** - Multi-language request examples (curl, Python, JS)
4. **Mock Server** - Generate mock API from spec for frontend dev
5. **Changelog Integration** - Link spec versions to CHANGELOG.md
6. **Versioning** - Support multiple API versions in documentation

## Troubleshooting

### Schemas not showing up

- Ensure schema is exported from `schemas/*.ts`
- Verify `zodToJsonSchema()` call in `swagger.ts`
- Check that schema is added to `components.schemas`
- Restart server to reload config

### Endpoints missing from docs

- Verify JSDoc comment syntax (must be `@openapi`)
- Check that route file is in `src/routes/*.ts` or `src/controllers/*.ts`
- Restart server
- Check server logs for swagger-jsdoc errors

### Authentication not working in UI

- Ensure JWT token includes "Bearer " prefix
- Check token is not expired (10-minute expiration)
- Verify endpoint has `security: [{ bearerAuth: [] }]`

## References

- [OpenAPI 3.0 Specification](https://swagger.io/specification/)
- [Swagger UI Documentation](https://swagger.io/docs/open-source-tools/swagger-ui/)
- [zod-to-json-schema](https://github.com/StefanTerdell/zod-to-json-schema)
- [swagger-jsdoc](https://github.com/Surnet/swagger-jsdoc)
