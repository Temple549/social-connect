# Social Connect Deployment Guide

This guide covers deploying Social Connect in various environments.


> **Since R6.1**
> - `docker-compose.yml` runs everything behind an https proxy. Only the proxy is reachable from outside. Set `WEBSITE_HOST` and `API_HOST`, both on one main domain.
> - The server does not start in production with missing or sample settings; it lists what is wrong.
> - New settings: `ALERT_EMAIL`, `TRUSTED_PROXIES` (set by `docker-compose.yml`). `MONGODB_DB_NAME` is gone: name the database in `MONGODB_URI`.
> - Parts of this guide below are older. It is rewritten in part 4 of the launch; see `.agent/rea/R6_PLAN.md`.
>
> **Since R2.2**
> - `RESEND_API_KEY` and `MAIL_FROM` are required.
> - `NEXT_PUBLIC_API_URL` is built into the frontend image. Set it in `.env` before building, and rebuild to change it.
> - `GET /health` on the backend answers 200, or 503 without MongoDB.
> - The MongoDB container now runs as a replica set. MongoDB and Redis ports are open only to this machine.
> - Posts more than an hour late are marked failed at startup, never published.

## Table of Contents
- [Quick Start (Docker)](#quick-start-docker)
- [Development Setup](#development-setup)
- [Production Deployment](#production-deployment)
- [Environment Variables](#environment-variables)
- [Security Checklist](#security-checklist)
- [Monitoring](#monitoring)
- [Troubleshooting](#troubleshooting)

## Quick Start (Docker)

### Prerequisites
- Docker 20.10+ and Docker Compose 2.0+
- MongoDB Atlas account (or local MongoDB)
- Cloudinary account
- Meta (Facebook) Developer App

### 1. Clone and Configure

```bash
# Clone repository
git clone <repository-url>
cd Social-connect

# Copy environment template
cp .env.docker.example .env

# Edit .env with your credentials
nano .env
```

### 2. Start Services

```bash
# Production build
docker-compose up -d

# Check status
docker-compose ps

# View logs
docker-compose logs -f
```

### 3. Access

- **Website:** https://WEBSITE_HOST
- **API:** https://API_HOST
- **API docs:** only when developing, at http://localhost:5000/api-docs

### 4. Stop Services

```bash
docker-compose down

# Remove volumes (data loss!)
docker-compose down -v
```

## Development Setup

### Local Development (No Docker)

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

### Docker Development (Hot Reload)

```bash
# Start with hot reload
docker-compose -f docker-compose.dev.yml up

# Rebuild after package changes
docker-compose -f docker-compose.dev.yml up --build
```

## Production Deployment

### Option 1: Docker on VPS/EC2

**1. Server Setup**
```bash
# Install Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose
```

**2. Deploy Application**
```bash
# Clone repository
git clone <repository-url>
cd Social-connect

# Configure environment
cp .env.docker.example .env
nano .env  # Add production credentials

# Start services
docker-compose up -d

# Enable auto-restart
docker update --restart=unless-stopped $(docker ps -q)
```

**3. Set Up Reverse Proxy (Nginx)**

```nginx
# /etc/nginx/sites-available/socialconnect
server {
    listen 80;
    server_name yourdomain.com;

    # Frontend
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    # Backend API
    location /api/ {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # Increase timeout for uploads
        proxy_read_timeout 300s;
        client_max_body_size 10M;
    }
}
```

**4. Enable HTTPS with Let's Encrypt**
```bash
sudo apt-get install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

### Option 2: Platform as a Service

#### Heroku

**backend/Procfile:**
```
web: node dist/server.js
```

```bash
heroku create socialconnect-api
heroku addons:create mongolab
heroku config:set NODE_ENV=production
heroku config:set JWT_ACCESS_SECRET=$(openssl rand -hex 32)
# Set other environment variables
git push heroku main
```

#### Vercel (Frontend Only)

```bash
cd frontend
vercel
# Follow prompts
# Add environment variables in Vercel dashboard
```

#### Railway

```bash
# Install Railway CLI
npm i -g @railway/cli

# Deploy
railway login
railway init
railway up
```

### Option 3: Kubernetes

See `k8s/` directory for Kubernetes manifests (to be added).

## Environment Variables

### Required Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `MONGODB_URI` | MongoDB connection string | `mongodb+srv://...` |
| `JWT_ACCESS_SECRET` | JWT signing secret (32+ chars) | Generated with crypto |
| `CLOUDINARY_*` | Cloudinary credentials | From dashboard |
| `META_APP_ID` | Meta (Facebook) App ID | From developers.facebook.com |
| `META_APP_SECRET` | Meta App Secret | From developers.facebook.com |
| `META_TOKEN_ENCRYPTION_KEY` | 32-byte key (base64) | Generated with crypto |

### Generating Secrets

```bash
# JWT Secret (64 hex characters)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Meta Encryption Key (32 bytes, base64)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### Environment-Specific Configuration

**Development:**
- `NODE_ENV=development`
- Detailed error messages
- CORS allows localhost
- Colorized logs

**Production:**
- `NODE_ENV=production`
- Sanitized errors
- Strict CORS
- JSON logs
- HTTPS required

### One Main Domain (required)

The login is a cookie that browsers send only within one site, so the frontend and the API must share a main
domain and both use https:

- one domain for both, with `/api/` sent to the backend, as in the Nginx example above; or
- two subdomains, such as `app.example.com` and `api.example.com`.

Two unrelated addresses, such as a free Vercel address and a free Railway address, do not work: users would have
to sign in again after every reload. Set `FRONTEND_URL` to the exact address of the frontend.

## Security Checklist

Before going live, verify:

### Secrets and Keys
- [ ] All secrets rotated from development
- [ ] JWT_ACCESS_SECRET is random and secure (32+ bytes)
- [ ] META_TOKEN_ENCRYPTION_KEY is properly generated
- [ ] Database credentials are strong
- [ ] `.env` files are gitignored

### Network Security
- [ ] HTTPS enabled with valid SSL certificate
- [ ] Frontend and API share one main domain (see above)
- [ ] CORS configured for production domain only
- [ ] Rate limiting enabled (default: configured)
- [ ] Security headers enabled (default: configured)

### Database
- [ ] MongoDB authentication enabled
- [ ] Database not publicly accessible
- [ ] Regular backups configured
- [ ] Connection string uses SSL/TLS

### Application
- [ ] NODE_ENV set to `production`
- [ ] Error messages sanitized (automatic in production)
- [ ] File upload limits enforced (default: 10MB)
- [ ] Request body size limited (default: 1MB)

### Meta OAuth
- [ ] App reviewed and approved by Meta
- [ ] Valid domains configured in Meta dashboard
- [ ] Redirect URIs whitelisted
- [ ] Permissions properly requested

### Monitoring
- [ ] Health check endpoints accessible
- [ ] Logs being collected
- [ ] Error tracking configured (optional)
- [ ] Uptime monitoring enabled (optional)

## Monitoring

### Health Checks

**Backend:**
```bash
curl http://localhost:5000/api/v1/
# Should return: "Social Connect API is running"
```

**Frontend:**
```bash
curl http://localhost:3000/
# Should return: 200 OK
```

### Docker Health Status
```bash
docker ps
# Check HEALTH column
```

### Logs

**View all logs:**
```bash
docker-compose logs -f
```

**View specific service:**
```bash
docker-compose logs -f backend
docker-compose logs -f frontend
```

**Follow logs with timestamp:**
```bash
docker-compose logs -f --timestamps backend
```

### Log Aggregation (Recommended for Production)

Configure log shipping to:
- **DataDog** - Application monitoring
- **CloudWatch** - AWS native
- **ELK Stack** - Self-hosted
- **Splunk** - Enterprise

## Scaling

### Horizontal Scaling

**Notes for scaling beyond single instance:**

1. **Rate limiting** - Current in-memory implementation doesn't scale
   - Migrate to Redis-backed rate limiting before scaling horizontally

2. **Sessions** - JWT tokens are stateless (scales well)

3. **File uploads** - Consider direct-to-Cloudinary uploads for high volume

4. **Database** - MongoDB Atlas handles scaling automatically

5. **Worker** - Scheduled content worker should run on single instance
   - Add distributed lock mechanism (Redis) if running multiple workers

### Load Balancer Configuration

```nginx
upstream backend {
    least_conn;
    server backend1:5000;
    server backend2:5000;
    server backend3:5000;
}

server {
    location /api/ {
        proxy_pass http://backend;
    }
}
```

## Backups

### Database Backup

**MongoDB Atlas:**
- Automatic backups enabled by default
- Point-in-time recovery available
- Download backups from Atlas dashboard

**Self-hosted MongoDB:**
```bash
# Backup
docker exec social-connect-mongodb mongodump --out=/backup

# Restore
docker exec social-connect-mongodb mongorestore /backup
```

### Application Backup

```bash
# Backup docker volumes
docker run --rm -v social-connect_mongodb-data:/data -v $(pwd):/backup alpine tar czf /backup/mongodb-backup.tar.gz /data

# Restore
docker run --rm -v social-connect_mongodb-data:/data -v $(pwd):/backup alpine tar xzf /backup/mongodb-backup.tar.gz -C /
```

## Troubleshooting

### Container Won't Start

```bash
# Check logs
docker-compose logs backend

# Common issues:
# - Missing environment variables
# - Port already in use
# - MongoDB connection failed
```

### Database Connection Failed

```bash
# Test MongoDB connection
docker exec -it social-connect-mongodb mongosh

# Check environment variables
docker-compose config
```

### Frontend Can't Reach Backend

```bash
# Check NEXT_PUBLIC_API_URL
# In docker-compose, should be: http://backend:5000/api/v1
# From browser, should be: http://localhost:5000/api/v1 or production URL
```

### Meta OAuth Not Working

1. Check redirect URI matches exactly in Meta dashboard
2. Verify app is in Live mode (not Development)
3. Check permissions are approved
4. Ensure HTTPS in production

### Rate Limit Issues

```bash
# Check rate limit logs
docker-compose logs backend | grep "rate limit"

# Adjust limits in backend/src/middleware/rate-limit.middleware.ts
```

### Out of Memory

```bash
# Check container stats
docker stats

# Increase memory limit in docker-compose.yml:
services:
  backend:
    mem_limit: 512m
```

## Updates and Maintenance

### Update Application

```bash
# Pull latest code
git pull

# Rebuild containers
docker-compose build

# Restart with new version
docker-compose up -d

# Remove old images
docker image prune
```

### Database Migration

```bash
# Backup first!
docker exec social-connect-mongodb mongodump --out=/backup

# Run migrations (when available)
docker-compose exec backend npm run migrate
```

### Zero-Downtime Deployment

```bash
# Start new version in parallel
docker-compose -p socialconnect-new up -d

# Health check new version
curl http://localhost:5001/api/v1/

# Switch load balancer to new version
# Stop old version
docker-compose -p socialconnect-old down
```

## Support

For deployment issues:
- GitHub Issues: <repository-url>/issues
- Email: support@socialconnect.com
- Documentation: https://docs.socialconnect.com
