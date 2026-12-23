# Mailtrap Email Sending Setup Guide

## Overview

Social Connect now uses Mailtrap for transactional email sending (password resets, notifications, etc.). Mailtrap provides reliable email delivery with sandbox testing capabilities.

## Installation

The Mailtrap SDK has been added to `package.json`. Install dependencies:

```bash
cd backend
npm install
```

## Configuration

### 1. Get Your Mailtrap API Token

1. Sign up or log in at [Mailtrap](https://mailtrap.io/signup)
2. Go to [API Tokens](https://mailtrap.io/settings/api-tokens)
3. Create a new token with **Admin** access
4. Copy the token value

### 2. Configure Environment Variables

Update your `backend/.env` file with the following values:

```bash
# Mailtrap Email Sending
MAILTRAP_API_TOKEN=your-api-token-here
MAILTRAP_USE_SANDBOX=true
MAILTRAP_INBOX_ID=your-inbox-id-here
MAIL_FROM=Social Connect <hello@yourdomain.com>
```

#### Required Values:

- **MAILTRAP_API_TOKEN**: Your API token from step 1
- **MAILTRAP_USE_SANDBOX**: Set to `true` for testing (sandbox mode) or `false` for live sending
- **MAILTRAP_INBOX_ID**: Required only when `MAILTRAP_USE_SANDBOX=true` (see below)
- **MAIL_FROM**: The "from" address for your emails

### 3. Get Your Sandbox Inbox ID (for Testing)

If you set `MAILTRAP_USE_SANDBOX=true`, you need to get your inbox ID:

1. Go to [Sandboxes](https://mailtrap.io/sandboxes)
2. Find your inbox (or create a new one)
3. Copy the inbox ID (shown next to the inbox name)
4. Set `MAILTRAP_INBOX_ID` in your `.env` file

**Example:**
```bash
MAILTRAP_INBOX_ID=123456
```

## Testing vs. Live Sending

### Sandbox Mode (Testing)

Sandbox mode is perfect for development and testing. Emails are captured in a virtual inbox instead of being sent to real recipients.

**Configuration:**
```bash
MAILTRAP_USE_SANDBOX=true
MAILTRAP_INBOX_ID=123456  # Your sandbox inbox ID
MAIL_FROM=Social Connect <hello@yourdomain.com>  # Can be any email
```

**Benefits:**
- No domain verification required
- Inspect HTML rendering and spam scores
- Test without risking real email deliveries
- View emails at: [https://mailtrap.io/sandboxes](https://mailtrap.io/sandboxes)

### Live Mode (Production)

For production, you need to verify your sending domain:

**Configuration:**
```bash
MAILTRAP_USE_SANDBOX=false
MAIL_FROM=Social Connect <hello@yourdomain.com>  # Must use verified domain
```

#### Verify Your Domain:

1. Go to [Sending Domains](https://mailtrap.io/domains)
2. Click **Add Domain** → Enter your domain (e.g., `yourdomain.com`)
3. Add the DNS records shown to your domain provider:
   - SPF (TXT record)
   - DKIM (2 CNAME records)
   - DMARC (TXT record)
4. Wait for DNS propagation (can take minutes to hours)
5. Click **Verify DNS Records** in Mailtrap

**DNS Example:**
```
Type: TXT
Name: yourdomain.com
Value: v=spf1 include:_spf.mailtrap.io ~all

Type: CNAME
Name: rwmt1._domainkey.yourdomain.com
Value: rwmt1.dkim.mailtrap.io

Type: CNAME
Name: rwmt2._domainkey.yourdomain.com
Value: rwmt2.dkim.mailtrap.io

Type: TXT
Name: _dmarc.yourdomain.com
Value: v=DMARC1; p=none;
```

## Usage Examples

### Sending a Simple Email

```typescript
import { mailtrap } from '../config/mailtrap';

await mailtrap.send({
  to: [{ email: 'user@example.com', name: 'John Doe' }],
  subject: 'Welcome to Social Connect!',
  text: 'Thanks for joining Social Connect.',
  html: '<h1>Welcome!</h1><p>Thanks for joining Social Connect.</p>',
});
```

### Sending with Template

First, create a template in [Mailtrap Templates](https://mailtrap.io/email-templates), then:

```typescript
import { mailtrap } from '../config/mailtrap';

await mailtrap.sendTemplate({
  to: [{ email: 'user@example.com' }],
  templateUuid: 'your-template-uuid',
  templateVariables: {
    name: 'John',
    action_url: 'https://yourdomain.com/activate',
  },
});
```

### Current Implementation

Password reset emails are already configured to use Mailtrap. Check `src/services/password-reset-email.service.ts` for the implementation.

## Testing Your Integration

1. **Start your backend:**
   ```bash
   npm run dev
   ```

2. **Trigger a password reset** via your API (e.g., POST to `/api/v1/auth/request-password-reset`)

3. **Check your inbox:**
   - Sandbox mode: Go to [https://mailtrap.io/sandboxes](https://mailtrap.io/sandboxes)
   - Live mode: Check the recipient's actual email

4. **View sent email logs:**
   - Go to [https://mailtrap.io/sending/email_logs](https://mailtrap.io/sending/email_logs)
   - See delivery status, opens, clicks, and more

## CLI Tool (Optional)

For quick testing, you can also use the Mailtrap CLI:

### Installation (Mac/Linux):
```bash
brew install mailtrap/cli/mailtrap
```

### Configure:
```bash
mailtrap configure --api-token YOUR_API_TOKEN
```

### Send Test Email:
```bash
mailtrap send transactional \
  --from 'Social Connect <hello@yourdomain.com>' \
  --to 'templenwafor2002@gmail.com' \
  --subject 'Test Email' \
  --text 'This is a test email from Mailtrap CLI'
```

## Environment-Specific Configuration

### Development (.env.development)
```bash
MAILTRAP_USE_SANDBOX=true
MAILTRAP_INBOX_ID=123456
MAIL_FROM=Social Connect <noreply@example.com>
```

### Staging (.env.staging)
```bash
MAILTRAP_USE_SANDBOX=true
MAILTRAP_INBOX_ID=789012
MAIL_FROM=Social Connect <noreply@staging.yourdomain.com>
```

### Production (.env.production)
```bash
MAILTRAP_USE_SANDBOX=false
# No MAILTRAP_INBOX_ID needed for live mode
MAIL_FROM=Social Connect <noreply@yourdomain.com>
```

## Monitoring & Debugging

### Email Logs
- View all sent emails: [https://mailtrap.io/sending/email_logs](https://mailtrap.io/sending/email_logs)
- Filter by status: delivered, bounced, rejected, etc.
- See delivery timeline and webhook events

### Sandbox Testing
- View captured emails: [https://mailtrap.io/sandboxes](https://mailtrap.io/sandboxes)
- Check spam score
- Inspect HTML/text rendering
- View email headers

### Common Issues

**Error: "Invalid MAILTRAP_API_TOKEN"**
- Make sure you've set the token in your `.env` file
- Verify the token is valid at [API Tokens](https://mailtrap.io/settings/api-tokens)

**Error: "Invalid MAILTRAP_INBOX_ID"**
- This error appears when `MAILTRAP_USE_SANDBOX=true` but `MAILTRAP_INBOX_ID` is missing or invalid
- Get your inbox ID from [Sandboxes](https://mailtrap.io/sandboxes)

**Emails not being received (live mode)**
- Verify your domain DNS records are correctly configured
- Check domain verification status at [Sending Domains](https://mailtrap.io/domains)
- Check email logs for delivery status

## API Documentation

- Full Mailtrap Docs: [https://docs.mailtrap.io](https://docs.mailtrap.io)
- Email API Guide: [https://docs.mailtrap.io/getting-started/email-api-smtp.md](https://docs.mailtrap.io/getting-started/email-api-smtp.md)
- Node.js SDK: [https://github.com/mailtrap/mailtrap-docs/blob/main/guides-and-tips/sdks/nodejs.md](https://github.com/mailtrap/mailtrap-docs/blob/main/guides-and-tips/sdks/nodejs.md)

## Support

If you encounter issues:
1. Check the [Mailtrap Help Center](https://docs.mailtrap.io)
2. View logs at [https://mailtrap.io/sending/email_logs](https://mailtrap.io/sending/email_logs)
3. Contact Mailtrap support from your dashboard
