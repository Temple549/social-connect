# Sorowave

> Called "Social Connect" until 2026-12-26. Folders, packages, containers and the repository keep that name.

Multi-tenant social media management platform for scheduling content, managing accounts, and monitoring campaigns across Facebook and Instagram.

## Features

✨ **Content Management**
- Create and schedule posts
- Multi-platform publishing (Facebook, Instagram)
- Media library with Cloudinary integration
- Draft/scheduled/published status tracking

🔐 **Authentication & Security**
- JWT-based authentication
- Multi-tenant workspace isolation
- Rate limiting on sensitive endpoints
- Comprehensive security audit completed

📱 **Social Account Management**
- Facebook Page connection
- Instagram Business/Creator account connection
- OAuth integration with Meta
- Token encryption and secure storage

💬 **Comments & Engagement**
- Retrieve comments from Facebook and Instagram
- Reply to comments directly from platform
- Unified comment management

📊 **Analytics & Insights**
- Platform-specific metrics (Facebook Insights, Instagram Insights)
- Dashboard analytics
- Campaign monitoring (Facebook Ads)

🔧 **Developer Experience**
- Interactive API documentation (Swagger/OpenAPI)
- Type-safe validation with Zod
- Structured logging with Winston
- Comprehensive error handling

## Tech Stack

**Backend:**
- Node.js 24 with TypeScript
- Express.js 5
- MongoDB with Mongoose
- JWT authentication
- Zod validation
- Winston logging
- Swagger/OpenAPI documentation

**Frontend:**
- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS
- React Query for state management
- Radix UI components

**Infrastructure:**
- Docker & Docker Compose
- MongoDB Atlas (production)
- Cloudinary (media storage)
- Meta Graph API (Facebook/Instagram)

## Quick Start

### Using Docker (Recommended)

```bash
# Clone repository
git clone <repository-url>
cd Social-connect

# Configure environment
cp .env.docker.example .env
# Edit .env with your credentials

# Start services
docker-compose up -d

# Access application
# Website: https://WEBSITE_HOST, API: https://API_HOST
```

### Local Development

**Prerequisites:**
- Node.js 24
- MongoDB (local or Atlas)
- Cloudinary account
- Meta Developer App

**Backend:**
```bash
cd backend
npm install
cp .env.example .env
# Edit .env
npm run dev
```

**Frontend:**
```bash
cd frontend
npm install
cp .env.example .env.local
# Edit .env.local
npm run dev
```

## Documentation

- **[API Documentation](http://localhost:5000/api-docs)** - Interactive Swagger UI
- **[Deployment Guide](./DEPLOYMENT.md)** - Production deployment instructions
- **[Security Audit](./backend/.agent/SECURITY_AUDIT.md)** - Security review findings
- **[Changelog](./backend/.agent/CHANGELOG.md)** - Version history and changes

## Environment Variables

### Backend Required

```env
MONGODB_URI=mongodb+srv://...
JWT_ACCESS_SECRET=<32+ character secret>
CLOUDINARY_CLOUD_NAME=<your-cloud-name>
CLOUDINARY_API_KEY=<your-api-key>
CLOUDINARY_API_SECRET=<your-api-secret>
META_APP_ID=<facebook-app-id>
META_APP_SECRET=<facebook-app-secret>
META_TOKEN_ENCRYPTION_KEY=<base64-32-byte-key>
FRONTEND_URL=http://localhost:3000
```

### Frontend Required

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1
```

See `.env.example` files for complete list.

## API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Create account
- `POST /api/v1/auth/login` - Login

### Content
- `POST /api/v1/content` - Create content
- `GET /api/v1/content` - List content
- `PATCH /api/v1/content/:id/schedule` - Schedule content

### Media
- `POST /api/v1/content/:id/media` - Upload media
- `GET /api/v1/content/:id/media` - List media

### Social Accounts
- `GET /api/v1/social-accounts/meta/connect` - Initiate OAuth
- `GET /api/v1/social-accounts/meta/callback` - OAuth callback
- `GET /api/v1/social-accounts/status` - Connection status

For complete API reference, visit `/api-docs` of a server that runs for development.

## Testing

```bash
# Backend tests
cd backend
npm test

# Frontend tests
cd frontend
npm test
```

## Production Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for detailed deployment instructions including:
- Docker deployment
- VPS/EC2 setup
- Platform-as-a-Service (Heroku, Vercel, Railway)
- Security checklist
- Monitoring setup

## Security

- ✅ JWT algorithm hardening (HS256)
- ✅ Rate limiting on auth/OAuth/upload endpoints
- ✅ HTTP security headers (CSP, HSTS, X-Frame-Options)
- ✅ CORS hardening
- ✅ Input validation with Zod
- ✅ Tenant isolation with comprehensive tests
- ✅ Upload limits and magic byte validation
- ✅ Error sanitization in production

Report security vulnerabilities to: security@socialconnect.com

## License

[MIT License](LICENSE)

## Support

- **Issues:** GitHub Issues
- **Email:** support@socialconnect.com
- **Documentation:** https://docs.socialconnect.com

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## Roadmap

### V1 (Current)
- ✅ Multi-tenant architecture
- ✅ Facebook & Instagram publishing
- ✅ Comment management
- ✅ Analytics dashboard
- ✅ Campaign monitoring
- ✅ Production hardening

### V2 (Planned)
- [ ] Twitter/X integration
- [ ] LinkedIn integration
- [ ] Content calendar view
- [ ] Team collaboration
- [ ] Advanced scheduling (best time to post)
- [ ] Bulk actions
- [ ] Refresh token support
- [ ] Webhooks for real-time updates

## Acknowledgments

Built with:
- [Express](https://expressjs.com/)
- [Next.js](https://nextjs.org/)
- [MongoDB](https://www.mongodb.com/)
- [Cloudinary](https://cloudinary.com/)
- [Meta Graph API](https://developers.facebook.com/docs/graph-api/)
