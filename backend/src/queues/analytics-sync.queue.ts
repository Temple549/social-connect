import { Queue, Job } from 'bullmq';
import { Types } from 'mongoose';
import { createQueue, createWorker } from './queue-factory';
import { QUEUE_NAMES, JOB_NAMES } from './queue-names';
import { syncPublicationInsights } from '../services/insights.service';
import { syncCampaigns, getCampaignInsights } from '../services/campaign.service';
import { AdCampaignMetric } from '../models/AdCampaignMetric';
import { log } from '../config/logger';

/**
 * Job data for syncing Facebook insights
 */
export interface SyncFacebookInsightsJobData {
  contentId: string;
  workspaceId: string;
  publicationId?: string;
}

/**
 * Job data for syncing Instagram insights
 */
export interface SyncInstagramInsightsJobData {
  contentId: string;
  workspaceId: string;
  publicationId?: string;
}

/**
 * Job data for syncing ad campaign metrics
 */
export interface SyncAdCampaignMetricsJobData {
  campaignId: string;
  workspaceId: string;
  adAccountId: string;
  dateStart?: string; // ISO date string
  dateStop?: string; // ISO date string
}

type AnalyticsSyncJobData =
  | SyncFacebookInsightsJobData
  | SyncInstagramInsightsJobData
  | SyncAdCampaignMetricsJobData;

let analyticsSyncQueue: Queue<AnalyticsSyncJobData>;

/**
 * Initialize the analytics sync queue
 */
export function initAnalyticsSyncQueue(): Queue<AnalyticsSyncJobData> {
  if (analyticsSyncQueue) {
    return analyticsSyncQueue;
  }

  analyticsSyncQueue = createQueue<AnalyticsSyncJobData>(QUEUE_NAMES.ANALYTICS_SYNC, {
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 30000, // Start with 30 seconds for analytics
      },
      removeOnComplete: {
        age: 86400 * 3, // Keep completed analytics jobs for 3 days
        count: 5000,
      },
      removeOnFail: {
        age: 86400 * 7, // Keep failed analytics jobs for 7 days
        count: 1000,
      },
    },
  });

  return analyticsSyncQueue;
}

/**
 * Process Facebook insights sync
 */
async function processFacebookInsights(job: Job<SyncFacebookInsightsJobData>): Promise<void> {
  const { contentId, workspaceId } = job.data;

  log.info('Syncing Facebook insights', {
    jobId: job.id,
    contentId,
    workspaceId,
  });

  try {
    const metrics = await syncPublicationInsights(
      new Types.ObjectId(contentId),
      new Types.ObjectId(workspaceId),
      'facebook'
    );

    log.info('Facebook insights synced', {
      jobId: job.id,
      contentId,
      workspaceId,
      metricsCount: metrics.length,
    });
  } catch (error) {
    log.error('Failed to sync Facebook insights', {
      jobId: job.id,
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Process Instagram insights sync
 */
async function processInstagramInsights(job: Job<SyncInstagramInsightsJobData>): Promise<void> {
  const { contentId, workspaceId } = job.data;

  log.info('Syncing Instagram insights', {
    jobId: job.id,
    contentId,
    workspaceId,
  });

  try {
    const metrics = await syncPublicationInsights(
      new Types.ObjectId(contentId),
      new Types.ObjectId(workspaceId),
      'instagram'
    );

    log.info('Instagram insights synced', {
      jobId: job.id,
      contentId,
      workspaceId,
      metricsCount: metrics.length,
    });
  } catch (error) {
    log.error('Failed to sync Instagram insights', {
      jobId: job.id,
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Process ad campaign metrics sync
 */
async function processAdCampaignMetrics(job: Job<SyncAdCampaignMetricsJobData>): Promise<void> {
  const { campaignId, workspaceId, adAccountId, dateStart, dateStop } = job.data;

  log.info('Syncing ad campaign metrics', {
    jobId: job.id,
    campaignId,
    workspaceId,
  });

  try {
    // First sync campaigns to ensure we have latest data
    await syncCampaigns(adAccountId, workspaceId);

    // Calculate date range (default: last 7 days)
    const endDate = dateStop ? new Date(dateStop) : new Date();
    const startDate = dateStart
      ? new Date(dateStart)
      : new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Fetch insights
    const insights = await getCampaignInsights(campaignId, workspaceId, startDate, endDate);

    // Persist metrics
    await AdCampaignMetric.findOneAndUpdate(
      {
        workspace: new Types.ObjectId(workspaceId),
        campaign: new Types.ObjectId(campaignId),
        dateStart: startDate,
        dateStop: endDate,
      },
      {
        $set: {
          impressions: insights.impressions,
          clicks: insights.clicks,
          spend: insights.spend,
          reach: insights.reach,
          syncedAt: new Date(),
        },
      },
      {
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    log.info('Ad campaign metrics synced', {
      jobId: job.id,
      campaignId,
      workspaceId,
      impressions: insights.impressions,
      clicks: insights.clicks,
      spend: insights.spend,
    });
  } catch (error) {
    log.error('Failed to sync ad campaign metrics', {
      jobId: job.id,
      campaignId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Initialize the analytics sync worker
 */
export function initAnalyticsSyncWorker(): void {
  createWorker<AnalyticsSyncJobData>(
    QUEUE_NAMES.ANALYTICS_SYNC,
    async (job) => {
      if (job.name === JOB_NAMES.SYNC_FACEBOOK_INSIGHTS) {
        await processFacebookInsights(job as Job<SyncFacebookInsightsJobData>);
      } else if (job.name === JOB_NAMES.SYNC_INSTAGRAM_INSIGHTS) {
        await processInstagramInsights(job as Job<SyncInstagramInsightsJobData>);
      } else if (job.name === JOB_NAMES.SYNC_AD_CAMPAIGN_METRICS) {
        await processAdCampaignMetrics(job as Job<SyncAdCampaignMetricsJobData>);
      } else {
        log.warn('Unknown job name in analytics sync queue', {
          jobName: job.name,
          jobId: job.id,
        });
      }
    },
    {
      concurrency: 5, // Process 5 analytics sync jobs concurrently
      limiter: {
        max: 30, // Max 30 analytics requests per minute (avoid Meta rate limits)
        duration: 60000,
      },
    }
  );

  log.info('Analytics sync worker initialized');
}

/**
 * Schedule Facebook insights sync
 */
export async function scheduleFacebookInsightsSync(data: {
  contentId: string;
  workspaceId: string;
  delay?: number;
}): Promise<string> {
  const queue = initAnalyticsSyncQueue();

  const job = await queue.add(
    JOB_NAMES.SYNC_FACEBOOK_INSIGHTS,
    {
      contentId: data.contentId,
      workspaceId: data.workspaceId,
    },
    {
      delay: data.delay || 0,
      jobId: `fb-insights-${data.workspaceId}-${data.contentId}-${Date.now()}`,
    }
  );

  log.info('Scheduled Facebook insights sync', {
    jobId: job.id,
    contentId: data.contentId,
    workspaceId: data.workspaceId,
  });

  return job.id!;
}

/**
 * Schedule Instagram insights sync
 */
export async function scheduleInstagramInsightsSync(data: {
  contentId: string;
  workspaceId: string;
  delay?: number;
}): Promise<string> {
  const queue = initAnalyticsSyncQueue();

  const job = await queue.add(
    JOB_NAMES.SYNC_INSTAGRAM_INSIGHTS,
    {
      contentId: data.contentId,
      workspaceId: data.workspaceId,
    },
    {
      delay: data.delay || 0,
      jobId: `ig-insights-${data.workspaceId}-${data.contentId}-${Date.now()}`,
    }
  );

  log.info('Scheduled Instagram insights sync', {
    jobId: job.id,
    contentId: data.contentId,
    workspaceId: data.workspaceId,
  });

  return job.id!;
}

/**
 * Schedule ad campaign metrics sync
 */
export async function scheduleAdCampaignMetricsSync(data: {
  campaignId: string;
  workspaceId: string;
  adAccountId: string;
  dateStart?: Date;
  dateStop?: Date;
  delay?: number;
}): Promise<string> {
  const queue = initAnalyticsSyncQueue();

  const job = await queue.add(
    JOB_NAMES.SYNC_AD_CAMPAIGN_METRICS,
    {
      campaignId: data.campaignId,
      workspaceId: data.workspaceId,
      adAccountId: data.adAccountId,
      dateStart: data.dateStart?.toISOString(),
      dateStop: data.dateStop?.toISOString(),
    },
    {
      delay: data.delay || 0,
      jobId: `ad-metrics-${data.workspaceId}-${data.campaignId}-${Date.now()}`,
    }
  );

  log.info('Scheduled ad campaign metrics sync', {
    jobId: job.id,
    campaignId: data.campaignId,
    workspaceId: data.workspaceId,
  });

  return job.id!;
}

/**
 * Schedule recurring analytics sync for a workspace
 * Repeats every 6 hours
 */
export async function scheduleRecurringAnalyticsSync(
  workspaceId: string,
  contentIds: string[]
): Promise<void> {
  const queue = initAnalyticsSyncQueue();

  // Schedule recurring sync for each content item
  for (const contentId of contentIds) {
    // Facebook insights
    await queue.add(
      JOB_NAMES.SYNC_FACEBOOK_INSIGHTS,
      {
        contentId,
        workspaceId,
      },
      {
        repeat: {
          pattern: '0 */6 * * *', // Every 6 hours
        },
        jobId: `recurring-fb-${workspaceId}-${contentId}`,
      }
    );

    // Instagram insights
    await queue.add(
      JOB_NAMES.SYNC_INSTAGRAM_INSIGHTS,
      {
        contentId,
        workspaceId,
      },
      {
        repeat: {
          pattern: '0 */6 * * *', // Every 6 hours
        },
        jobId: `recurring-ig-${workspaceId}-${contentId}`,
      }
    );
  }

  log.info('Scheduled recurring analytics sync', {
    workspaceId,
    contentCount: contentIds.length,
  });
}

/**
 * Get analytics sync queue
 */
export function getAnalyticsSyncQueue(): Queue<AnalyticsSyncJobData> {
  return analyticsSyncQueue || initAnalyticsSyncQueue();
}
