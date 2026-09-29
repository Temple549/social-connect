# Scheduling Skill

Content scheduling rules currently:
- only draft content can be scheduled
- scheduledAt must be valid
- scheduledAt must be in the future
- status becomes scheduled

A later worker must safely claim due work and prevent duplicate publishing.
