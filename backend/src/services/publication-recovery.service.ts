import { randomUUID } from 'node:crypto';
import { log } from '../config/logger';
import { publishingConfig } from '../config/publishing';
import { Content } from '../models/Content';
import { Publication } from '../models/Publication';
import { within } from '../utils/within';
import { ensurePublicationJob } from '../queues/scheduled-publishing.queue';
import { findUnsettledPublications, reconcilePublication } from './publication-orchestrator.service';
import { PublicationService, StoredPublication } from './PublicationService';

export interface RecoverySummary {
  adopted: number;
  reconciled: number;
  missed: number;
  jobsCreated: number;
}

const LEGACY_GRACE_MS = 10 * 60_000;
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error');

/**
 * Give publications saved before R2.2 the fields that recovery relies on. One found in
 * `publishing` may already have been sent, so it is treated as sent. Posts used to stay
 * `scheduled` after a failure, so their status is corrected as well.
 */
async function adoptOlderPublications(): Promise<number> {
  let adopted = 0;
  const older = Publication.find({ operationId: { $exists: false } })
    .lean<StoredPublication[]>()
    .cursor();
  for await (const publication of older) {
    const content = await Content.findOne({ _id: publication.content, workspace: publication.workspace }).lean();
    if (!content) continue;
    const startedAt = publication.lastAttemptAt ?? new Date();
    const result = await Publication.updateOne(
      { _id: publication._id, operationId: { $exists: false }, status: publication.status },
      {
        $set: {
          operationId: randomUUID(),
          dueAt: content.scheduledAt ?? new Date(0),
          ...(publication.status === 'publishing'
            ? {
                submittedAt: startedAt,
                submittedText: content.caption ?? '',
                leaseExpiresAt: new Date(startedAt.getTime() + LEGACY_GRACE_MS),
              }
            : {}),
        },
      }
    );
    if (result.modifiedCount === 1) {
      adopted += 1;
      await PublicationService.syncContentStatus(publication.content, publication.workspace);
    }
  }
  return adopted;
}

/** Check abandoned and unclear publications. One failure must not stop the others. */
async function settleUnclear(): Promise<number> {
  let settled = 0;
  for (const { _id } of await findUnsettledPublications()) {
    try {
      if ((await reconcilePublication(_id)) !== 'skipped') settled += 1;
    } catch (error) {
      log.error('Could not reconcile a publication', { publicationId: _id.toString(), error: messageOf(error) });
    }
  }
  return settled;
}

async function failMissed(): Promise<number> {
  let missed = 0;
  const late = Publication.find({
    status: { $in: ['pending', 'queued'] },
    dueAt: { $lt: new Date(Date.now() - publishingConfig.maxLatenessMs) },
  })
    .lean<StoredPublication[]>()
    .cursor();
  for await (const publication of late) {
    const failed = await PublicationService.failMissed(publication, {
      code: 'SCHEDULE_MISSED',
      message: 'The scheduled time passed while publishing was unavailable. It was not published. You can reschedule it.',
    });
    if (failed) {
      missed += 1;
      await PublicationService.syncContentStatus(publication.content, publication.workspace);
    }
  }
  return missed;
}

/** Compare what MongoDB says is due soon with the queue, and create the jobs that are missing. */
async function restoreMissingJobs(): Promise<number> {
  let created = 0;
  const due = Publication.find({
    status: { $in: ['pending', 'queued'] },
    operationId: { $exists: true },
    dueAt: { $lte: new Date(Date.now() + publishingConfig.recoveryHorizonMs) },
  })
    .sort({ dueAt: 1 })
    .lean<StoredPublication[]>()
    .cursor();
  for await (const publication of due) {
    const isNew = await within(publishingConfig.queueTimeoutMs, ensurePublicationJob(publication), 'Redis');
    if (isNew) created += 1;
  }
  return created;
}

let running = false;

/** One recovery pass. MongoDB is the source of truth; the queue is rebuilt from it. */
export async function recoverPublications(): Promise<RecoverySummary | null> {
  if (running) return null;
  running = true;
  const summary: RecoverySummary = { adopted: 0, reconciled: 0, missed: 0, jobsCreated: 0 };
  try {
    summary.adopted = await adoptOlderPublications();
    summary.reconciled = await settleUnclear();
    summary.missed = await failMissed();
    // Last, because it needs Redis and the steps above do not.
    summary.jobsCreated = await restoreMissingJobs();
  } catch (error) {
    log.warn('Publishing recovery did not finish and will run again', { error: messageOf(error) });
  } finally {
    running = false;
  }
  if (Object.values(summary).some((count) => count > 0)) {
    log.info('Publishing recovery made changes', { ...summary });
  }
  return summary;
}

let timer: NodeJS.Timeout | undefined;
let passes: Promise<unknown> = Promise.resolve();

const startPass = () => {
  passes = Promise.all([passes, recoverPublications()]);
};

export function startPublicationRecovery(): void {
  if (timer) return;
  timer = setInterval(startPass, publishingConfig.recoveryIntervalMs);
  startPass();
}

/** Resolves when a pass that is running has saved its results. */
export async function stopPublicationRecovery(): Promise<void> {
  clearInterval(timer);
  timer = undefined;
  await passes;
}
