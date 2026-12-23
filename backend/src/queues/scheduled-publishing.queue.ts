import { Job, Queue } from 'bullmq';
import { Types } from 'mongoose';
import { log } from '../config/logger';
import { runPublication } from '../services/publication-orchestrator.service';
import type { StoredPublication } from '../services/PublicationService';
import { createQueue, createWorker } from './queue-factory';
import { JOB_NAMES, QUEUE_NAMES } from './queue-names';

/** Only a pointer. What to publish, and whether to, is always read from MongoDB. */
export interface PublishJobData {
  publicationId: string;
  contentId: string;
  workspaceId: string;
  operationId: string;
}

let queue: Queue<PublishJobData> | undefined;

export function initScheduledPublishingQueue(): Queue<PublishJobData> {
  queue ??= createQueue<PublishJobData>(QUEUE_NAMES.SCHEDULED_PUBLISHING, {
    defaultJobOptions: {
      // Retries are planned in MongoDB. Queue retries would run without its safeguards.
      attempts: 1,
      removeOnComplete: { age: 86_400 * 7, count: 10_000 },
      removeOnFail: { age: 86_400 * 30, count: 10_000 },
    },
  });
  return queue;
}

export const getScheduledPublishingQueue = initScheduledPublishingQueue;

/** One ID per attempt of an operation: repeats are ignored, but a retry is never mistaken for one. */
function jobIdOf(publication: StoredPublication): string {
  return `publication-${publication.operationId}-${publication.attempts + 1}`;
}

async function addJob(publication: StoredPublication): Promise<void> {
  await initScheduledPublishingQueue().add(
    JOB_NAMES.PUBLISH_PUBLICATION,
    {
      publicationId: publication._id.toString(),
      contentId: publication.content.toString(),
      workspaceId: publication.workspace.toString(),
      operationId: publication.operationId!,
    },
    {
      jobId: jobIdOf(publication),
      delay: Math.max(0, (publication.dueAt?.getTime() ?? 0) - Date.now()),
    }
  );
}

/**
 * Make sure a waiting publication has a job that will run. Returns whether one was created.
 * A finished job with a publication still waiting did nothing, so it is replaced.
 */
export async function ensurePublicationJob(publication: StoredPublication): Promise<boolean> {
  const existing = await initScheduledPublishingQueue().getJob(jobIdOf(publication));
  if (existing) {
    const state = await existing.getState();
    if (state !== 'completed' && state !== 'failed') return false;
    await existing.remove();
  }
  await addJob(publication);
  return true;
}

export async function removePublicationJob(publication: StoredPublication): Promise<void> {
  if (!publication.operationId) return;
  const job = await initScheduledPublishingQueue().getJob(jobIdOf(publication));
  await job?.remove();
}

async function processJob(job: Job<PublishJobData>): Promise<string> {
  const { publicationId, workspaceId, operationId } = job.data;
  if (job.name !== JOB_NAMES.PUBLISH_PUBLICATION || !operationId) {
    // Jobs from before R2.2. Recovery creates their replacements from MongoDB.
    log.warn('Ignored an outdated publishing job', { jobId: job.id, jobName: job.name });
    return 'skipped';
  }
  return runPublication({
    publicationId: new Types.ObjectId(publicationId),
    workspaceId: new Types.ObjectId(workspaceId),
    operationId,
  });
}

export function initScheduledPublishingWorker(): void {
  createWorker<PublishJobData>(QUEUE_NAMES.SCHEDULED_PUBLISHING, processJob, {
    concurrency: 3,
    // Stay well inside Meta's limits
    limiter: { max: 20, duration: 60_000 },
  });
  log.info('Scheduled publishing worker initialized');
}
