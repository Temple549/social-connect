# Database Skill

- Inspect schema and indexes before changing queries.
- Scope tenant data by workspace.
- Add indexes based on real query patterns.
- Use unique indexes only when duplicates violate the business rule.
- Use transactions when multiple writes must be atomic.
- Avoid unbounded list endpoints; introduce pagination when scale requires it.
