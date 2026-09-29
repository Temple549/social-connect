# Test Plan

## Authentication
- registration creates User + Workspace atomically
- duplicate email is rejected
- correct login succeeds
- wrong password is rejected
- suspended user is rejected
- invalid/expired JWT is rejected

## Tenant isolation
- user A cannot list user B content
- user A cannot retrieve user B content
- user A cannot update user B content
- user A cannot schedule user B content
- user A cannot attach media to user B content
- user A cannot list/delete user B media

## Content
- create draft
- list newest first
- retrieve own content
- missing content is 404
- caption update
- invalid caption type
- schedule only draft content
- schedule future time
- reject past/invalid time

## Media
- valid image upload
- valid video upload
- unsupported MIME type rejected
- oversized upload rejected
- missing file rejected
- Cloudinary upload failure handled
- successful Cloudinary + successful DB creates Media
- successful Cloudinary + failed DB triggers cleanup
- media listing is workspace/content scoped
- delete removes Cloudinary asset and DB record
- deleting another workspace's media is rejected

## Publishing
- Facebook-only publication
- Instagram-only publication
- simultaneous publication
- Facebook success + Instagram failure
- provider timeout
- duplicate publication prevention
- idempotent retry

## OAuth
- callback state validation
- token storage security
- revoked connection
- expired token
- duplicate account connection
- disconnect
