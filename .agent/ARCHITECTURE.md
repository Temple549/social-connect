# Architecture

## Request flow

Frontend
→ API route
→ middleware
→ controller
→ service
→ database/provider
→ controller response

## Layer responsibilities

### Routes
Endpoint definitions and middleware composition only.

### Middleware
Authentication, workspace context, request-level access checks, upload parsing where appropriate.

### Controllers
HTTP request parsing, basic runtime validation, service invocation, HTTP response/error translation.

### Services
Business rules, transactions, tenant checks, state transitions, provider orchestration.

### Models
Schema definitions, defaults, indexes, database-level constraints.

### Providers
External service configuration and API calls.

## Tenant context

JWT
→ authenticated user ID
→ workspace lookup
→ authenticated workspace ID
→ tenant-scoped query

Do not trust a workspace ID supplied by the browser when the server can derive it.

## Resource relationships

User
└── Workspace.owner
    ├── SocialAccount
    ├── Content
    │   └── Media
    └── Publication
        ├── Content
        └── SocialAccount

## Publication model

Content and Publication are separate.

A single Content can produce multiple Publications:
- Facebook: published
- Instagram: failed

Do not collapse platform-specific results into one Content-level outcome.

## Publishing and background work

MongoDB decides what is published; Redis only wakes workers. A recovery pass compares the two and
settles anything a stopped worker left behind. Workers run inside the API process, and any number of
API processes may run. Design, states and error rules: [PUBLISHING.md](PUBLISHING.md).
