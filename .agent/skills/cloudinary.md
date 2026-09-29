# Cloudinary Skill

Keep Cloudinary SDK configuration in its own config/provider module.

Required backend configuration:
- CLOUDINARY_CLOUD_NAME
- CLOUDINARY_API_KEY
- CLOUDINARY_API_SECRET

Never expose the API secret.

Use upload_stream for the current buffer-based development flow.
Consider chunked/direct upload strategies when scale or file size requires them.

Provider operations should return normalized application data rather than leaking raw provider objects throughout the codebase.
