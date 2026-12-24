# Mailtrap Quick Start Guide

## What You Need to Do

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Get Your Mailtrap API Token
1. Go to: https://mailtrap.io/settings/api-tokens
2. Create a new token with **Admin** access
3. Copy the token

### 3. Get Your Sandbox Inbox ID (for testing)
1. Go to: https://mailtrap.io/sandboxes
2. Find or create an inbox
3. Copy the inbox ID (number shown next to inbox name)

### 4. Update Your .env File

Open `backend/.env` and replace these values:

```bash
# Replace these 3 values:
MAILTRAP_API_TOKEN=paste_your_token_here
MAILTRAP_INBOX_ID=paste_inbox_id_here
MAILTRAP_USE_SANDBOX=true

# Update this to your actual domain or keep as-is for testing:
MAIL_FROM=Social Connect <hello@yourdomain.com>
```

**⚠️ REQUIRED VALUES:**
- `MAILTRAP_API_TOKEN` - Your API token from step 2
- `MAILTRAP_INBOX_ID` - Your inbox ID from step 3 (only needed when MAILTRAP_USE_SANDBOX=true)
- `MAILTRAP_USE_SANDBOX` - Set to `true` for testing (recommended to start)

### 5. Test It

Start your backend:
```bash
cd backend
npm run dev
```

Trigger a password reset email via your API, then check:
- **View captured emails:** https://mailtrap.io/sandboxes
- **View email logs:** https://mailtrap.io/sending/email_logs

## Switching to Live Sending (Production)

When ready to send real emails:

1. **Verify your domain** at https://mailtrap.io/domains
   - Add domain → Get DNS records → Add to your domain provider
   - Wait for verification (can take minutes to hours)

2. **Update .env:**
   ```bash
   MAILTRAP_USE_SANDBOX=false
   MAIL_FROM=Social Connect <hello@yourdomain.com>  # Must use verified domain
   # Remove MAILTRAP_INBOX_ID (not needed for live mode)
   ```

## CLI Tool (Optional)

For quick testing from command line:

**Install (Mac/Linux):**
```bash
brew install mailtrap/cli/mailtrap
```

**Configure:**
```bash
mailtrap configure --api-token YOUR_API_TOKEN
```

**Send test email:**
```bash
mailtrap send transactional \
  --from 'Social Connect <hello@yourdomain.com>' \
  --to 'templenwafor2002@gmail.com' \
  --subject 'Test Email' \
  --text 'Hello from Mailtrap!'
```

## Where to Find Things

- **Email Logs:** https://mailtrap.io/sending/email_logs
- **Sandbox Inbox:** https://mailtrap.io/sandboxes
- **API Tokens:** https://mailtrap.io/settings/api-tokens
- **Domains:** https://mailtrap.io/domains
- **Documentation:** https://docs.mailtrap.io

## Full Setup Guide

See `backend/MAILTRAP_SETUP.md` for complete documentation and examples.

## What Changed in Your Code

### New Files Created:
- `backend/src/config/mailtrap.ts` - Mailtrap client configuration
- `backend/src/services/notification-email.service.ts` - Example email templates

### Modified Files:
- `backend/.env.example` - Added Mailtrap config
- `backend/src/config/env.ts` - Added Mailtrap environment variables
- `backend/src/services/password-reset-email.service.ts` - Migrated from Nodemailer to Mailtrap SDK
- `backend/package.json` - Replaced `nodemailer` with `mailtrap` dependency

### Old SMTP Config Removed:
The old SMTP configuration (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`) and Nodemailer dependency have been fully replaced with Mailtrap's modern API-based SDK.
