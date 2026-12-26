# Resend Email Setup Guide

## Overview

Social Connect now uses **Resend** for transactional email sending (password resets, notifications, etc.). Resend provides 3,000 free emails per month with no credit card required!

## Why Resend?

- ✅ **3,000 emails/month FREE** (forever)
- ✅ No credit card required
- ✅ Send to real users immediately
- ✅ Simple, developer-friendly API
- ✅ Perfect for MVPs and startups

## Quick Setup (3 Steps)

### 1. Get Your API Key

1. Sign up at [Resend](https://resend.com/signup)
2. Go to [API Keys](https://resend.com/api-keys)
3. Click **Create API Key**
4. Copy the key

### 2. Update Your .env File

Open `backend/.env` and set these values:

```bash
# Replace with your actual API key from step 1
RESEND_API_KEY=re_your_actual_key_here

# For testing, use Resend's test domain (no verification needed!)
MAIL_FROM=Social Connect <onboarding@resend.dev>
```

**That's it!** You can now send emails immediately.

### 3. Test It

```bash
cd backend
npm install
npm run dev
```

Trigger a password reset via your API, and the email will be sent to the actual recipient!

## Free Tier Limits

- **3,000 emails/month** (100 per day)
- No credit card required
- Fully functional - not a trial
- Perfect for development and small apps

## Using Test Domain

Resend provides `onboarding@resend.dev` for testing:

```bash
MAIL_FROM=Social Connect <onboarding@resend.dev>
```

This works immediately with no verification! Great for:
- Local development
- Testing
- MVPs
- Small projects under 3,000 emails/month

## Verify Your Own Domain (For Production)

When you're ready to use your own domain:

### 1. Add Your Domain

1. Go to [Domains](https://resend.com/domains)
2. Click **Add Domain**
3. Enter your domain (e.g., `yourdomain.com`)

### 2. Add DNS Records

Add these DNS records at your domain provider:

```
Type: TXT
Name: @ (or your domain)
Value: [Provided by Resend]

Type: MX
Name: @ (or your domain)
Value: [Provided by Resend]
Priority: 10
```

### 3. Verify Domain

1. Click **Verify** in Resend dashboard
2. Wait for DNS propagation (usually a few minutes)

### 4. Update .env

```bash
MAIL_FROM=Social Connect <hello@yourdomain.com>
```

## Usage Examples

### Send Simple Email

```typescript
import { resend } from '../config/resend';

await resend.send({
  to: [{ email: 'user@example.com', name: 'John Doe' }],
  subject: 'Welcome!',
  text: 'Thanks for joining!',
  html: '<h1>Welcome!</h1><p>Thanks for joining!</p>',
});
```

### Password Reset (Already Implemented)

The password reset email service is already configured to use Resend. Check `src/services/password-reset-email.service.ts`.

### Welcome Emails

Example notification emails are available in `src/services/notification-email.service.ts`.

## Monitoring

View all sent emails at [https://resend.com/emails](https://resend.com/emails)

- See delivery status
- View email content
- Check opens and clicks (if tracking enabled)
- Debug any issues

## When You Exceed Free Tier

When you need more than 3,000 emails/month:

**Pro Plan** - $20/month for 50,000 emails
- Still very affordable
- No per-email charges
- All features included

Check current pricing: [https://resend.com/pricing](https://resend.com/pricing)

## Configuration Reference

### Environment Variables

```bash
# Required
RESEND_API_KEY=re_xxxxxxxxxxxx

# Required - Sender email address
# Use onboarding@resend.dev for testing (no verification)
# Use your own domain for production (requires verification)
MAIL_FROM=Social Connect <onboarding@resend.dev>

# Required - Frontend URL for password reset links
FRONTEND_URL=http://localhost:3000
```

## Troubleshooting

### Error: "Invalid RESEND_API_KEY"

- Make sure you've set `RESEND_API_KEY` in your `.env` file
- Verify the key is correct at [API Keys](https://resend.com/api-keys)
- Key should start with `re_`

### Emails not being received

**Using onboarding@resend.dev:**
- Should work immediately, no setup needed
- Check spam folder
- Check [email logs](https://resend.com/emails) for delivery status

**Using your own domain:**
- Verify domain DNS records are correct
- Check domain status at [Domains](https://resend.com/domains)
- Wait for DNS propagation (can take up to 48 hours)

### Daily limit exceeded (100 emails/day)

Free tier has a daily limit of 100 emails. To send more:
- Upgrade to Pro plan ($20/month)
- Or wait until the next day (limit resets at midnight UTC)

## API Documentation

- **Resend Docs**: [https://resend.com/docs](https://resend.com/docs)
- **Node.js Guide**: [https://resend.com/docs/send-with-nodejs](https://resend.com/docs/send-with-nodejs)
- **API Reference**: [https://resend.com/docs/api-reference](https://resend.com/docs/api-reference)

## Migration from Mailtrap

If you previously used Mailtrap, all email sending has been migrated to Resend. The API is similar, so your code should work without changes.

Key differences:
- No sandbox mode (use test email addresses)
- Simpler configuration (no sandbox/live toggle)
- More generous free tier (3,000 vs sandbox only)

## Support

- **Email Logs**: [https://resend.com/emails](https://resend.com/emails)
- **Documentation**: [https://resend.com/docs](https://resend.com/docs)
- **Support**: support@resend.com
