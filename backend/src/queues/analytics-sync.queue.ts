import { syncPublicationInsights } from '../services/insights.service';
import { defineEngagementQueue } from './engagement-queue';
import { JOB_NAMES, QUEUE_NAMES } from './queue-names';

const insights = defineEngagementQueue(
  QUEUE_NAMES.ANALYTICS_SYNC,
  JOB_NAMES.SYNC_INSIGHTS,
  syncPublicationInsights
);

export const initAnalyticsSyncQueue = insights.queue;
export const initAnalyticsSyncWorker = insights.startWorker;
export const scheduleInsightsSync = insights.schedule;
