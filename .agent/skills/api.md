# API Skill

Keep endpoints resource-oriented and consistent.

For protected routes:
authenticate → requireWorkspace → controller

Controllers validate request shape and translate service outcomes to HTTP.
Services do business-rule enforcement.

Update API_SPEC.md when endpoint contracts change.
