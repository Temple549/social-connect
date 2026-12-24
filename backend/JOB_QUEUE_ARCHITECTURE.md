> **Publishing changed in R2.2.** Where this file describes scheduled publishing, `.agent/PUBLISHING.md` applies instead.

# Job Queue Architecture

## Overview

Social Connect uses **BullMQ** with **Redis** for reliable background job processing. This architecture replaces the previous interval-based worker with a robust, scalable queue system that provides:

- **Automatic retries** with exponential backoff
- **Rate limiting** per workspace to prevent abuse
- **Dead letter queue** for failed job analysis
- **Comprehensive monitoring** and metrics
- **Graceful shutdown** and job recovery

## Architecture Components

### Core Components

```
┌─────────────────────────────────────────────────────────────┐
│                     Application Layer                        │
│  (content.service, publication-orchestrator.service)         │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ├─► scheduleContentPublication()
                     ├─► scheduleFacebookInsightsSync()
                     └─► scheduleCommentsForNewPublication()
                     │
┌────────────────────▼────────────────────────────────────────┐
│                    Queue Layer                               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │  Scheduled   │  │  Analytics   │  │   Comment    │      │
│  │  Publishing  │  │     Sync     │  │     Sync     │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
└────────────────────┬────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────────┐
│                    Redis (Job Store)                         │
│  • Job data and state                                        │
│  • Rate limiting counters                                    │
│  • Worker coordination                                       │
└────────────────────┬────────────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────────────┐
│                   Worker Layer                               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │   Publish    │  │   Sync       │  │   Sync       │      │
│  │   Worker     │  │   Worker     │  │   Worker     │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ├─► MongoDB (Content, Publications, Metrics)
                     └─► Meta API (Facebook, Instagram)
```

## Queue Types

### 1. Scheduled Publishing Queue

**Purpose:** Execute scheduled social media posts at their designated time.

**Job Types:**
- `publish-content`: Main scheduled publishing job
- `retry-publication`: Retry failed publications

**Configuration:**
- Concurrency: 3 workers
- Rate limit: 20 jobs/minute (system-wide)
- Workspace limit: 100 jobs/hour
- Retry: 3 attempts with exponential backoff (1min, 5min, 15min)
- Retention: Failed jobs kept indefinitely for review

**Flow:**
1. User schedules content via API
2. `scheduleContentPublication()` creates delayed job
3. Job executes at scheduled time
4. On success: marks content published, schedules analytics/comment sync
5. On failure: retries automatically or moves to DLQ

### 2. Analytics Sync Queue

**Purpose:** Periodically sync metrics from Facebook/Instagram.

**Job Types:**
- `sync-insights`: Fetch the metrics of one post on one platform

**Configuration:**
- Concurrency: 5 workers
- Rate limit: 30 jobs/minute (respect Meta API limits)
- Workspace limit: 200 jobs/hour
- Retry: 3 attempts with 30s exponential backoff
- Scheduling: decided in `engagement-sync.service.ts` from times kept in MongoDB: hourly on the first day, every 6 hours in the first week, daily until day 30

**Flow:**
1. Triggered automatically after successful publication
2. Initial sync after 1 hour (allows metrics to accumulate)
3. The next read is planned in MongoDB; nothing repeats in Redis
4. Fetches metrics from Meta API
5. Stores in MongoDB Metric collection

### 3. Comment Sync Queue

**Purpose:** Continuously sync comments from published posts.

**Job Types:**
- `sync-comments`: Fetch the comments of one post on one platform

**Configuration:**
- Concurrency: 5 workers
- Rate limit: 30 jobs/minute
- Workspace limit: 200 jobs/hour
- Retry: 3 attempts with 30s exponential backoff
- Scheduling: decided in `engagement-sync.service.ts` from times kept in MongoDB: hourly on the first day, every 6 hours in the first week, daily until day 30

**Flow:**
1. Triggered automatically after successful publication
2. Initial sync after 5 minutes
3. The next read is planned in MongoDB; nothing repeats in Redis
4. Fetches comments from Meta API
5. Stores in MongoDB Comment collection

### 4. Dead Letter Queue (DLQ)

**Purpose:** Capture permanently failed jobs for analysis and manual retry.

**Configuration:**
- All jobs that exhaust retry attempts automatically move to DLQ
- Jobs kept indefinitely
- Manual retry capability via API
- Tracks failure reason, attempt count, original queue

**Monitoring:**
- Grouped by queue and job type
- Failure reason analysis
- Manual retry endpoint

## Rate Limiting

### Workspace-Level Limits

Prevents individual workspaces from flooding the queue system:

```typescript
{
  'scheduled-publishing': {
    maxJobs: 100,
    windowMs: 3600000, // 1 hour
  },
  'analytics-sync': {
    maxJobs: 200,
    windowMs: 3600000,
  },
  'comment-sync': {
    maxJobs: 200,
    windowMs: 3600000,
  },
}
```

### Implementation

- **Storage:** Redis sorted sets (ZSET) with timestamps
- **Algorithm:** Sliding window
- **Response:** 429 status code with `resetAt` timestamp
- **Cleanup:** Automatic via `ZREMRANGEBYSCORE`
- **Failure mode:** Fail open (allows jobs if Redis unavailable)

### API Endpoint

```
GET /api/v1/jobs/workspace/rate-limits
```

Returns current usage and remaining quota for all queues.

## Monitoring & Metrics

### Queue Metrics

Each queue tracks:
- **Job counts:** waiting, active, completed, failed, delayed
- **Processing rate:** jobs per minute
- **Average latency:** milliseconds per job
- **Failure rate:** percentage of failed jobs
- **Worker count:** active workers

### System Metrics

Aggregated across all queues:
- **Total jobs:** sum of all job states
- **Overall processing rate**
- **Overall failure rate**
- **Health status:** automatic issue detection

### Health Checks

Automatically detects:
- High failure rate (>10%)
- Stalled queues (jobs waiting, no workers)
- Paused queues
- Excessive failed jobs (>100)

### API Endpoints

```
GET /api/v1/jobs/health              # Queue health check
GET /api/v1/jobs/metrics             # System-wide metrics
GET /api/v1/jobs/queues              # All queue metrics
GET /api/v1/jobs/queues/:name        # Specific queue metrics
GET /api/v1/jobs/queues/:name/jobs   # Recent jobs (filterable)
GET /api/v1/jobs/workspace           # Workspace-scoped metrics
GET /api/v1/jobs/dead-letter         # DLQ statistics
POST /api/v1/jobs/dead-letter/:id/retry  # Manual job retry
```

## Job Lifecycle

### Successful Job

```
Created → Waiting → Active → Completed → [Retained 24h] → Removed
```

### Failed Job (Retryable)

```
Created → Waiting → Active → Failed
                       ↓
                    Delayed (backoff)
                       ↓
                    Waiting → Active → Failed
                       ↓
                    Delayed (longer backoff)
                       ↓
                    Waiting → Active → Completed
```

### Failed Job (Non-Retryable)

```
Created → Waiting → Active → Failed → Dead Letter Queue
```

### Job Retention

- **Completed jobs:** 24 hours or last 1,000 jobs
- **Failed jobs:** 7 days or last 5,000 jobs (except scheduled publishing)
- **Scheduled publishing failures:** Kept indefinitely
- **Dead letter queue:** Kept indefinitely

## Configuration

### Environment Variables

```bash
# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=           # Optional
REDIS_DB=0
REDIS_MAX_RETRIES=3

# Existing MongoDB, Meta, etc. remain unchanged
```

### Queue Initialization

Queues and workers are initialized automatically on server startup:

```typescript
// backend/src/server.ts
await initializeWorkers();  // Starts all queue workers

// Graceful shutdown
process.on('SIGTERM', () => shutdownWorkers());
process.on('SIGINT', () => shutdownWorkers());
```

## Development

### Running Locally

1. **Install Redis:**
   ```bash
   # macOS
   brew install redis
   brew services start redis

   # Ubuntu/Debian
   sudo apt-get install redis-server
   sudo systemctl start redis

   # Windows
   # Use Docker or WSL2
   docker run -d -p 6379:6379 redis:7-alpine
   ```

2. **Install dependencies:**
   ```bash
   cd backend
   npm install
   ```

3. **Update .env:**
   ```bash
   REDIS_HOST=localhost
   REDIS_PORT=6379
   ```

4. **Start server:**
   ```bash
   npm run dev
   ```

### Testing

Run job queue tests:

```bash
npm test
```

Tests cover:
- Queue and worker creation
- Job scheduling and execution
- Retry logic and backoff
- Dead letter queue
- Rate limiting
- Metrics collection
- Job deduplication
- Cleanup and retention

### Monitoring in Development

Access monitoring endpoints:

```bash
# Health check
curl http://localhost:5000/api/v1/jobs/health \
  -H "Authorization: Bearer YOUR_TOKEN"

# System metrics
curl http://localhost:5000/api/v1/jobs/metrics \
  -H "Authorization: Bearer YOUR_TOKEN"

# Workspace rate limits
curl http://localhost:5000/api/v1/jobs/workspace/rate-limits \
  -H "Authorization: Bearer YOUR_TOKEN"
```

## Production Deployment

### Redis Setup

**Option 1: Managed Redis (Recommended)**
- AWS ElastiCache
- Google Cloud Memorystore
- Azure Cache for Redis
- Redis Cloud

**Option 2: Self-Hosted**
- Use Redis Sentinel for high availability
- Enable persistence (RDB + AOF)
- Configure max memory policies
- Set up monitoring and alerts

### Docker Deployment

Redis is included in `docker-compose.yml`:

```yaml
services:
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis-data:/data
    command: redis-server --appendonly yes
```

### Environment Configuration

```bash
# Production .env
REDIS_HOST=your-redis-host.com
REDIS_PORT=6379
REDIS_PASSWORD=your-secure-password
REDIS_DB=0
REDIS_MAX_RETRIES=3
```

### Scaling Considerations

**Horizontal Scaling:**
- Multiple backend instances can share the same Redis instance
- Workers automatically coordinate via Redis
- No additional configuration needed

**Queue Concurrency:**
- Adjust per queue based on load and API rate limits
- Monitor worker utilization
- Scale Redis vertically if needed

**Monitoring:**
- Set up alerts for high failure rates
- Monitor queue depth (waiting jobs)
- Track processing latency
- Watch Redis memory usage

## Troubleshooting

### Queue is Stalled

**Symptoms:** Jobs stuck in waiting, no active jobs

**Solutions:**
1. Check Redis connection
2. Verify workers are running: `GET /api/v1/jobs/queues/:name`
3. Check worker logs for errors
4. Restart workers: `docker-compose restart backend`

### High Failure Rate

**Symptoms:** Many failed jobs, high error rate

**Solutions:**
1. Check dead letter queue: `GET /api/v1/jobs/dead-letter`
2. Review failure reasons
3. Check Meta API status
4. Verify database connectivity
5. Review worker logs

### Rate Limit Exceeded

**Symptoms:** 429 responses when scheduling jobs

**Solutions:**
1. Check workspace rate limits: `GET /api/v1/jobs/workspace/rate-limits`
2. Wait for window to reset
3. Review if limits need adjustment
4. Check for retry storms

### Redis Connection Issues

**Symptoms:** Jobs not being created, "Redis connection error" logs

**Solutions:**
1. Verify Redis is running
2. Check REDIS_HOST and REDIS_PORT in .env
3. Test Redis connection: `redis-cli ping`
4. Check network/firewall rules
5. Review Redis logs

## Migration from Old Worker

The old `ScheduledContentWorker` (interval-based) has been completely replaced. Key changes:

**Before:**
```typescript
const worker = new ScheduledContentWorker();
worker.start();  // Polls every 30 seconds
```

**After:**
```typescript
// Jobs scheduled explicitly when content is scheduled
await scheduleContentPublication({
  contentId,
  workspaceId,
  scheduledFor: date,
});
```

**Benefits:**
- No polling overhead
- Precise execution timing
- Automatic retries
- Better error handling
- Comprehensive monitoring

## Best Practices

1. **Always handle rate limits** - Check for 429 errors and display user-friendly messages
2. **Monitor the dead letter queue** - Review failed jobs regularly
3. **Set up alerts** - High failure rates, stalled queues, DLQ growth
4. **Use job deduplication** - Pass unique `jobId` to prevent duplicates
5. **Implement circuit breakers** - For external API calls in workers
6. **Log structured data** - All workers use Winston with metadata
7. **Test retry logic** - Ensure workers handle transient failures
8. **Review metrics regularly** - Processing rates, latency, failures
9. **Plan for scaling** - Monitor Redis and worker capacity
10. **Document custom jobs** - If adding new queues or job types

## Future Enhancements

Potential improvements:

- **Priority queues** - Urgent vs normal job processing
- **Job scheduling UI** - Visual queue management dashboard
- **Advanced retry strategies** - Per-job-type retry configuration
- **Job dependencies** - Chain jobs with parent-child relationships
- **Webhooks** - External notifications for job events
- **Multi-region** - Distributed queue processing
- **Job archival** - Long-term storage of job history
- **Performance optimization** - Job batching, bulk operations

---

**Last Updated:** 2026-10-02  
**Version:** 1.0.0  
**Maintained by:** Social Connect Engineering Team
