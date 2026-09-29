# Authentication Skill

Current design:
- email/password
- bcrypt
- JWT access token

Rules:
- password hash select:false
- explicitly include password only for credential verification
- generic invalid-credential response
- verify JWT signature and expiry
- keep sensitive provider credentials out of JWT
- access token contains minimal identity information
