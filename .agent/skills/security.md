# Security Skill

Treat all client data and provider data as untrusted.

Protect:
- passwords
- JWT secrets
- OAuth credentials
- Cloudinary secrets
- provider access tokens

Check:
- tenant isolation
- input validation
- upload restrictions
- error leakage
- secret logging
- unsafe redirects/provider callbacks
- replay/idempotency where relevant
