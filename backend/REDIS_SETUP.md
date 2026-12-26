# Redis Setup Guide

## Overview

Redis is used for background job processing in Social Connect. The backend server will start **without Redis**, but certain features requiring background jobs will not function.

## Features Requiring Redis

When Redis is **not available**, these features won't work:
- ✗ **Scheduled Publishing** - Content scheduled for future posting won't be processed
- ✗ **Analytics Sync** - Automatic syncing of insights from Facebook/Instagram won't run
- ✗ **Comment Sync** - Automatic fetching of new comments won't run
- ✗ **Failed Job Retry** - Failed publishing attempts won't be retried automatically

When Redis **is available**, all features work:
- ✓ Full background job processing
- ✓ Scheduled content publishing
- ✓ Automatic analytics and comment syncing
- ✓ Rate limiting for external API calls
- ✓ Automatic retry of failed jobs

## Quick Setup Options

### Option 1: Docker (Recommended - Easiest)

```bash
# Start Redis
docker run -d --name social-connect-redis -p 6379:6379 redis:7-alpine

# Stop Redis
docker stop social-connect-redis

# Start again later
docker start social-connect-redis

# Remove Redis container
docker rm -f social-connect-redis
```

### Option 2: Windows Native

1. Download Redis for Windows: https://github.com/microsoftarchive/redis/releases
2. Extract to a folder (e.g., `C:\Redis`)
3. Run `redis-server.exe`
4. Keep the window open while developing

### Option 3: WSL2 (Windows Subsystem for Linux)

```bash
# Install Redis
wsl sudo apt-get update
wsl sudo apt-get install redis-server

# Start Redis
wsl redis-server --daemonize yes

# Check status
wsl redis-cli ping
# Should return: PONG

# Stop Redis
wsl redis-cli shutdown
```

## Configuration

Redis is configured in your `.env` file:

```env
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0
REDIS_MAX_RETRIES=3
```

## Verifying Redis Connection

After starting Redis, restart your backend server. You should see:

```
✓ Redis client connected
✓ Redis connection verified
✓ Background job workers initialized
```

If Redis is not available, you'll see:

```
⚠ Failed to initialize background workers - Redis may not be available
⚠ Server will continue without background job processing
```

## Production Deployment

For production, you'll need a Redis instance. Options include:
- **Redis Cloud** (redis.com) - Free tier available
- **AWS ElastiCache** - Managed Redis on AWS
- **Azure Cache for Redis** - Managed Redis on Azure
- **DigitalOcean Managed Redis** - Simple managed option
- **Self-hosted** - Run your own Redis server

## Troubleshooting

### Connection Errors

**Error**: "Connection is closed" or "ECONNREFUSED"
- **Cause**: Redis is not running
- **Solution**: Start Redis using one of the methods above

**Error**: "Connection timeout"
- **Cause**: Wrong host/port configuration
- **Solution**: Verify `REDIS_HOST` and `REDIS_PORT` in `.env`

**Error**: "NOAUTH Authentication required"
- **Cause**: Redis requires a password but none is configured
- **Solution**: Set `REDIS_PASSWORD` in `.env`

### Checking if Redis is Running

**Windows:**
```cmd
netstat -an | findstr :6379
```

**Linux/WSL:**
```bash
redis-cli ping
# Should return: PONG
```

## Development Workflow

For most frontend development and API testing, Redis is **optional**. You only need Redis when:
- Testing scheduled publishing functionality
- Testing analytics/comment sync features
- Testing the complete end-to-end publishing flow
- Running the full integration test suite

For basic development (creating content, uploading media, connecting social accounts), the server works fine without Redis.
