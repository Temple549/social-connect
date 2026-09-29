# Media Skill

Media uses Cloudinary for actual files and MongoDB for metadata.

Flow:
request
→ auth
→ workspace
→ upload parser
→ provider upload
→ metadata persistence

Rules:
- only supported image/video types
- enforce upload size limit
- verify Content belongs to workspace
- never accept workspace/owner as authoritative client metadata
- cleanup provider asset when DB persistence fails
- media retrieval/deletion must remain tenant-scoped
