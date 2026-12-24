# Email Architecture Decision

## Why Mailtrap SDK (Not Nodemailer)?

### Executive Summary
This project uses **Mailtrap SDK exclusively** for all email functionality. Nodemailer was previously installed but has been **removed** as it was redundant.

---

## Comparison: Nodemailer vs Mailtrap

| Feature | Nodemailer | Mailtrap SDK |
|---------|-----------|--------------|
| **Purpose** | Generic SMTP transport library | Complete email testing + sending platform |
| **Flexibility** | Works with any SMTP provider | Mailtrap service only |
| **Testing** | Requires separate testing tools | Built-in sandbox testing |
| **Setup Complexity** | More configuration needed | Simpler API-based approach |
| **Provider Lock-in** | No lock-in (SMTP standard) | Locked to Mailtrap service |
| **Best For** | Flexibility, multiple providers | Rapid development, testing focus |

---

## Why We Chose Mailtrap

### 1. **Unified Testing + Production**
```typescript
// Same code works for both testing and production
// Just flip MAILTRAP_USE_SANDBOX environment variable

// Testing mode - emails captured in sandbox
MAILTRAP_USE_SANDBOX=true

// Production mode - real emails sent
MAILTRAP_USE_SANDBOX=false
```

### 2. **Zero SMTP Configuration**
```typescript
// ❌ Nodemailer - Complex SMTP setup required
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
  },
  tls: {
    rejectUnauthorized: process.env.NODE_ENV === 'production'
  }
});

// ✅ Mailtrap - Simple API token
const client = new MailtrapClient({ 
  token: process.env.MAILTRAP_API_TOKEN 
});
```

### 3. **Built-in Email Testing**
- **Sandbox inbox** captures all test emails without sending
- **No risk of accidentally emailing users** during development
- **Email inspection tools** (HTML preview, spam score, headers)
- **Share test emails** with teammates via URL

### 4. **Template Support**
```typescript
// Mailtrap supports both inline HTML and pre-built templates
await mailtrap.sendTemplate({
  to: [{ email: 'user@example.com' }],
  templateUuid: 'abc-123',
  templateVariables: { userName: 'John' }
});
```

### 5. **Email Analytics**
- Delivery rates
- Open rates (if enabled)
- Click tracking (if enabled)
- Bounce monitoring

---

## Trade-offs We Accepted

### ✅ **Pros**
1. Faster development (no SMTP debugging)
2. Safe testing environment (sandbox mode)
3. Better developer experience
4. Built-in monitoring and analytics
5. Single SDK for testing + production

### ⚠️ **Cons**
1. **Vendor lock-in** - Migrating to another provider requires code changes
2. **Cost** - Free tier is generous, but paid plans required for high volume
3. **Service dependency** - If Mailtrap is down, emails don't send (same risk with any email provider though)

---

## Migration Path (If Needed)

If you need to switch from Mailtrap to another provider in the future:

### Option 1: Switch to Nodemailer
Replace Mailtrap SDK with Nodemailer + any SMTP provider (SendGrid, AWS SES, Mailgun, etc.)

**Effort:** Medium (2-4 hours)
- Update `backend/src/config/mailtrap.ts` → `backend/src/config/email.ts`
- Replace `mailtrap.send()` calls with `nodemailer.sendMail()`
- Update environment variables (SMTP credentials)
- Test all email flows

### Option 2: Switch to Another SDK
Use provider-specific SDK (SendGrid, Mailgun, Postmark, etc.)

**Effort:** Medium (2-4 hours)
- Similar to Option 1, but with provider's SDK
- May need to refactor email templates
- Update environment configuration

### Option 3: Create Email Abstraction Layer
Build an adapter pattern that supports multiple providers

**Effort:** High (1-2 days)
- Create `IEmailProvider` interface
- Implement adapters for Mailtrap, SendGrid, SES, etc.
- Environment-based provider selection
- Future provider changes become trivial

---

## Current Architecture

```
Email Services Layer
├── notification-email.service.ts     (Welcome, publication success/failure)
├── password-reset-email.service.ts   (Password reset flow)
└── (future) marketing-email.service.ts

              ↓ Uses

Mailtrap Config Layer
└── config/mailtrap.ts                (Client setup, sandbox/live mode)

              ↓ Uses

Mailtrap SDK
└── node_modules/mailtrap             (Official Mailtrap SDK)

              ↓ Calls

Mailtrap API
└── https://send.api.mailtrap.io/     (Mailtrap's email infrastructure)
```

---

## Environment Configuration

### Required Variables
```bash
# API Authentication
MAILTRAP_API_TOKEN=your_api_token_here

# Sender Configuration
MAIL_FROM=Social Connect <hello@yourdomain.com>

# Testing Mode (Sandbox)
MAILTRAP_USE_SANDBOX=true
MAILTRAP_INBOX_ID=123456            # Required when sandbox enabled

# Production Mode
MAILTRAP_USE_SANDBOX=false
# MAILTRAP_INBOX_ID not needed      # Emails sent to real recipients
```

### Security Notes
1. **Never commit** `MAILTRAP_API_TOKEN` to Git
2. **Rotate tokens** periodically (every 90 days recommended)
3. **Use separate tokens** for dev/staging/production environments
4. **Verify domain** before enabling production mode
5. **Monitor email logs** for suspicious activity

---

## Email Types in This Project

### 1. Transactional Emails (User-triggered)
- ✅ **Password reset** - Implemented
- ✅ **Welcome email** - Implemented
- ✅ **Publication success** - Implemented
- ✅ **Publication failure** - Implemented
- 🔜 **Email verification** - Future
- 🔜 **Account security alerts** - Future

### 2. Notification Emails (System-triggered)
- 🔜 **Scheduled post reminders** - Future
- 🔜 **Weekly analytics reports** - Future
- 🔜 **Comment notifications** - Future
- 🔜 **Low credit warnings** - Future

### 3. Marketing Emails (Opt-in)
- 🔜 **Feature announcements** - Future
- 🔜 **Newsletter** - Future
- 🔜 **Product updates** - Future

---

## Testing Strategy

### Local Development
1. Set `MAILTRAP_USE_SANDBOX=true`
2. All emails captured in sandbox inbox
3. No actual email delivery
4. View at: https://mailtrap.io/sandboxes

### Staging Environment
1. Keep sandbox mode enabled
2. Use separate Mailtrap account/inbox
3. Test with real data, captured emails

### Production Environment
1. Set `MAILTRAP_USE_SANDBOX=false`
2. Verify domain at: https://mailtrap.io/domains
3. Monitor sending logs: https://mailtrap.io/sending/email_logs
4. Set up alerts for high bounce rates

---

## Cost Analysis

### Mailtrap Pricing (as of 2026)
- **Free Tier**: 1,000 emails/month (sandbox unlimited)
- **Starter**: $15/month - 10,000 emails
- **Business**: $50/month - 100,000 emails
- **Enterprise**: Custom pricing

### Cost Estimate for Social Connect
- **Year 1**: Free tier likely sufficient (< 1,000 emails/month)
- **Growth**: ~500 active users × 4 emails/month = 2,000 emails → Starter plan
- **Scale**: 5,000 users × 4 emails/month = 20,000 emails → Business plan

### Alternative Costs (for comparison)
- **SendGrid**: Similar pricing (~$15-50/month)
- **AWS SES**: $0.10 per 1,000 emails (cheapest, but more complex)
- **Mailgun**: Similar pricing to Mailtrap
- **Self-hosted**: "Free" but requires maintenance, deliverability work

---

## Conclusion

**Mailtrap is the right choice for this project** because:
1. ✅ Rapid development with built-in testing
2. ✅ Simple setup (one API token vs SMTP config)
3. ✅ Unified dev/prod workflow
4. ✅ Cost-effective for expected volume
5. ✅ Great developer experience

The vendor lock-in risk is **acceptable** because:
- Migration path exists if needed (2-4 hours effort)
- Alternative providers have similar pricing
- No custom Mailtrap features in use (just standard sending)

## Related Documentation
- [MAILTRAP_SETUP.md](./MAILTRAP_SETUP.md) - Detailed setup guide
- [MAILTRAP_QUICK_START.md](../MAILTRAP_QUICK_START.md) - Quick start for new developers
- [Email Services](./src/services/) - Implementation code
