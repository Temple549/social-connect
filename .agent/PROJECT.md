# Social Connect — Project Context

Sorowave (called "Social Connect" until 2026-12-26) is a SaaS-style social media management platform for content creators, small business owners, and companies.

## V1

Platforms:
- Facebook
- Instagram

Core capabilities:
- account registration/login
- workspace creation
- content creation
- caption editing
- media upload
- scheduling
- social account connection
- publishing
- comments and replies
- content performance monitoring
- monitoring of existing ad campaigns

Future platforms:
- X
- LinkedIn
- TikTok
- YouTube

## V1 workspace model

- one user owns one workspace
- Owner is the initial role
- Workspace is the tenant boundary
- do not trust client-supplied workspace IDs for authorization

## Current backend

- Node.js
- Express
- TypeScript
- MongoDB Atlas
- Mongoose
- bcrypt
- JSON Web Tokens
- Cloudinary
- Multer

Backend root currently used by the project:
`C:\Social-connect\backend`

API base during development:
`http://localhost:3000/api/v1`
