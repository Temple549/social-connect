# Frontend Media Skill

Use for image/video upload and media display.

1. Inspect backend upload field name and limits.
2. Validate supported file types and size before upload.
3. Use multipart/form-data for actual files.
4. Let the HTTP client/browser set multipart boundaries.
5. Show upload progress when the chosen client supports it safely.
6. Never expose Cloudinary API secrets.
7. Handle partial/failure states clearly.
8. Do not assume an upload succeeded until the backend confirms persistence.
