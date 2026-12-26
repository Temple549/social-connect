# How the API contract works

`backend/src/contracts/` is the only place request and response shapes are defined. Everything else is derived from it:

| Used by | How |
|---|---|
| Request validation | `validateRequest(endpoints.x)` in the routes |
| Responses | `respond(res, endpoints.x, body)` parses the body before sending, so undeclared fields never leave |
| API docs | `config/swagger.ts` builds OpenAPI at `/api-docs` and `/api-docs.json` |
| Frontend | A generated copy in `frontend/lib/contracts/`, used by `request(endpoints.x, ...)` |
| Tests | `tests/api-contract.test.ts` calls the real app and checks each response |

## Adding or changing an endpoint

1. Define the schemas in the matching file in `src/contracts/`. Import only `zod` and other contract files there.
2. Add an entry to `src/contracts/endpoints.ts`.
3. Add the route with `validateRequest(endpoints.x)`, and answer with `respond`. Convert stored documents in `utils/serializers.ts`.
4. Run `npm run contracts:sync` and commit the frontend copy.
5. Add a call to `tests/api-contract.test.ts`. It fails if a route and the registry disagree.

Never edit `frontend/lib/contracts/` by hand. CI runs `npm run contracts:check` and fails if it differs.
