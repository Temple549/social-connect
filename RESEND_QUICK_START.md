# Resend Quick Start Guide

## What You Need to Do

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Get Your Resend API Key
1. Go to: https://resend.com/signup (create free account)
2. Go to: https://resend.com/api-keys
3. Click **Create API Key**
4. Copy the key (starts with `re_`)

### 3. Update Your .env File

Open `backend/.env` and replace these values:

```bash
# Paste your API key here:
RESEND_API_KEY=re_paste_your_actual_key_here

# For testing, use this (works immediately, no verification!):
MAIL_FROM=Social Connect <onboarding@resend.dev>
```

**⚠️ REQUIRED VALUE:**
- `RESEND_API_KEY` - Your API key from step 2

### 4. Test It

Start your backend:
```bash
cd backend
npm run dev
```

Trigger a password reset email via your API, then check the recipient's actual inbox!

## Why Resend?

- ✅ **3,000 emails/month FREE forever**
- ✅ No credit card required
- ✅ Send to real users immediately
- ✅ No verification needed for `onboarding@resend.dev`

## What Changed in Your Code

### Modified Files:
- `backend/.env` - Switched from Mailtrap to Resend config
- `backend/.env.example` - Updated with Resend config
- `backend/src/config/env.ts` - Changed environment variables
- `backend/src/config/resend.ts` - New Resend client (replaced mailtrap.ts)
- `backend/src/services/password-reset-email.service.ts` - Now uses Resend
- `backend/src/services/notification-email.service.ts` - Now uses Resend
- `backend/package.json` - Added `resend` package

### What Works:
- Password reset emails
- Notification emails  
- Welcome emails
- All email sending features

## Using Your Own Domain (Optional)

When ready to use your own email address:

1. **Add domain** at https://resend.com/domains
2. **Add DNS records** provided by Resend
3. **Wait for verification** (few minutes)
4. **Update .env:**
   ```bash
   MAIL_FROM=Social Connect <hello@yourdomain.com>
   ```

## Where to Find Things

- **Email Logs:** https://resend.com/emails
- **API Keys:** https://resend.com/api-keys
- **Domains:** https://resend.com/domains
- **Documentation:** https://resend.com/docs

## Full Setup Guide

See `RESEND_SETUP.md` for complete documentation and examples.

## Free Tier

- 3,000 emails/month
- 100 emails/day
- No credit card required
- No expiration

Perfect for development, MVPs, and small apps!
