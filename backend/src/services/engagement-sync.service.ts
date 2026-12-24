import type { Types } from 'mongoose';
import { log } from '../config/logger';
import { Publication } from '../models/Publication';
import { scheduleInsightsSync } from '../queues/analytics-sync.queue';
import { scheduleCommentsSync } from '../queues/comment-sync.queue';
import { within } from '../utils/within';
import { accountOf } from './published-post';
import type { StoredPublication } from './PublicationService';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const PASS_INTERVAL_MS = 5 * MINUTE;
const BATCH_SIZE = 200;
const QUEUE_TIMEOUT_MS = 2_000;
/** Before this there is nothing to read. */
const FIRST_SYNC_AGE_MS = 10 * MINUTE;
const LAST_SYNC_AGE_MS = 30 * DAY;

/** New posts change quickly, old ones hardly at all. After the last sync age, never. */
export function syncIntervalMs(ageMs: number): number {
  if (ageMs < DAY) return HOUR;
  if (ageMs < 7 * DAY) return 6 * HOUR;
  return DAY;
}

/**
 * Queue a read of comments and insights for every published post that is due. The next time
 * is kept in MongoDB, so nothing is lost with Redis, and an account that is disconnected or
 * expired simply gets no jobs. Returns how many posts were queued.
 */
export async function syncDueEngagement(now = new Date()): Promise<number> {
  const due = await Publication.find({
    status: 'published',
    platformPostId: { $exists: true },
    publishedAt: {
      $gte: new Date(now.getTime() - LAST_SYNC_AGE_MS),
      $lte: new Date(now.getTime() - FIRST_SYNC_AGE_MS),
    },
    $or: [{ nextSyncAt: { $exists: false } }, { nextSyncAt: { $lte: now } }],
  })
    .sort({ nextSyncAt: 1 })
    .limit(BATCH_SIZE)
    .lean<StoredPublication[]>();

  let queued = 0;
  for (const post of due) {
    const setNext = (from: Date | undefined, to: Date | undefined) =>
      Publication.updateOne(
        { _id: post._id, nextSyncAt: from ?? { $exists: false } },
        to ? { $set: { nextSyncAt: to } } : { $unset: { nextSyncAt: 1 } },
        { timestamps: false }
      );
    const nextSyncAt = new Date(now.getTime() + syncIntervalMs(now.getTime() - post.publishedAt!.getTime()));
    // Of several servers, only the one that moves the time queues the jobs.
    if ((await setNext(post.nextSyncAt, nextSyncAt)).modifiedCount !== 1) continue;
    if (!(await accountOf(post))) continue;

    const job = {
      contentId: (post.content as Types.ObjectId).toString(),
      workspaceId: post.workspace.toString(),
      platform: post.platform,
    };
    try {
      await within(QUEUE_TIMEOUT_MS, Promise.all([scheduleCommentsSync(job), scheduleInsightsSync(job)]), 'Redis');
      queued += 1;
    } catch (error) {
      await setNext(nextSyncAt, post.nextSyncAt);
      throw error;
    }
  }
  return queued;
}

let timer: NodeJS.Timeout | undefined;
let running = false;

async function runPass(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const queued = await syncDueEngagement();
    if (queued > 0) log.info('Queued comment and insight reads', { posts: queued });
  } catch (error) {
    log.warn('Comments and insights could not be queued and will be tried again', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  } finally {
    running = false;
  }
}

export function startEngagementSync(): void {
  if (timer) return;
  timer = setInterval(() => void runPass(), PASS_INTERVAL_MS);
  void runPass();
}

export function stopEngagementSync(): void {
  clearInterval(timer);
  timer = undefined;
}
