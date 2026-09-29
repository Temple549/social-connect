# Authorization Skill

Authentication answers: who is the caller?

Authorization answers: may this caller perform this operation on this resource?

For Social Connect V1, workspace ownership is the primary authorization boundary.

Never treat a valid JWT as permission to access every resource.
Always verify tenant/resource relationships.
