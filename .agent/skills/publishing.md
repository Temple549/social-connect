# Publishing Skill

Publishing creates/updates Publication records, not a single global Content result.

A publication should track:
- platform
- social account
- status
- platform post ID
- published time
- error

Handle partial success independently by platform.
Use idempotency or duplicate-detection before retries.
