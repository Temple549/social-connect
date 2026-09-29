# Error Handling Skill

Prefer centralized application errors with consistent HTTP mapping.

Eventually standardize:
- validation errors
- authentication errors
- authorization errors
- not found
- conflicts
- provider errors
- unexpected internal errors

Do not expose provider secrets or sensitive stack traces to clients.
Preserve original failures when cleanup also fails.
