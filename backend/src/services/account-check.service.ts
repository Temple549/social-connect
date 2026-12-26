import type { Types } from 'mongoose';
import { log } from '../config/logger';
import { SocialAccount } from '../models/SocialAccount';
import { verifySocialAccount } from './meta.service';

const HOUR_MS = 3_600_000;
const CHECK_INTERVAL_MS = 24 * HOUR_MS;
/** After Meta could not be reached. */
const RETRY_MS = HOUR_MS;
const PASS_INTERVAL_MS = 10 * 60_000;
const BATCH_SIZE = 50;

/**
 * Ask Meta once a day whether each connected account still works. Meta does not tell apps when
 * access ends, so without this the first sign would be a post that fails. Reads only.
 */
export async function checkDueAccounts(now = new Date()): Promise<{ checked: number; ended: number }> {
  const due = await SocialAccount.find({
    status: 'connected',
    $or: [
      { nextCheckAt: { $lte: now } },
      // Never planned: due a day after it was connected or checked by hand
      {
        nextCheckAt: { $exists: false },
        lastCheckedAt: { $not: { $gt: new Date(now.getTime() - CHECK_INTERVAL_MS) } },
      },
    ],
  })
    .sort({ nextCheckAt: 1 })
    .limit(BATCH_SIZE)
    .select('workspace nextCheckAt')
    .lean<Array<{ _id: Types.ObjectId; workspace: Types.ObjectId; nextCheckAt?: Date }>>();

  const summary = { checked: 0, ended: 0 };
  for (const { _id, workspace, nextCheckAt } of due) {
    const plan = (from: Date | undefined, at: Date) =>
      SocialAccount.updateOne(
        { _id, status: 'connected', nextCheckAt: from ?? { $exists: false } },
        { $set: { nextCheckAt: at } },
        { timestamps: false }
      );
    const next = new Date(now.getTime() + CHECK_INTERVAL_MS);
    // Of several servers, only the one that moves the time asks
    if ((await plan(nextCheckAt, next)).modifiedCount !== 1) continue;
    try {
      const { status } = await verifySocialAccount(_id.toString(), workspace.toString());
      summary.checked += 1;
      if (status !== 'connected') summary.ended += 1;
    } catch (error) {
      // No answer says nothing about the account, so it stays as it is
      await plan(next, new Date(now.getTime() + RETRY_MS));
      log.warn('An account could not be checked and will be asked about again', {
        accountId: _id.toString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
  return summary;
}

let timer: NodeJS.Timeout | undefined;
let running = false;

async function runPass(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const summary = await checkDueAccounts();
    if (summary.checked > 0) log.info('Checked connected accounts', summary);
  } catch (error) {
    log.warn('Connected accounts could not be checked and will be tried again', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  } finally {
    running = false;
  }
}

export function startAccountChecks(): void {
  if (timer) return;
  timer = setInterval(() => void runPass(), PASS_INTERVAL_MS);
  void runPass();
}

export function stopAccountChecks(): void {
  clearInterval(timer);
  timer = undefined;
}
