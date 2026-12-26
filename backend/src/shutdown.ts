import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { log } from './config/logger';
import { shutdownWorkers } from './queues/init-workers';
import { stopAccountChecks } from './services/account-check.service';
import { stopEngagementSync } from './services/engagement-sync.service';
import { stopPublicationRecovery } from './services/publication-recovery.service';
import { stopUploadCleaning } from './services/video-upload.service';
import { within } from './utils/within';

/** Timings. Tests shorten them; nothing else should change them at run time. */
export const shutdownConfig = {
  /** Requests that take longer are cut off, so that posts being sent get the rest of the time. */
  requestsMs: 8_000,
  /** Web hosts end a process that takes longer. Must stay below their limit. */
  totalMs: 25_000,
};

/** No new requests. Running ones finish, idle connections are closed. */
async function finishRequests(server: Server): Promise<void> {
  const finished = new Promise<void>((resolve) => server.close(() => resolve()));
  server.closeIdleConnections();
  await within(shutdownConfig.requestsMs, finished, 'The last requests').catch(() => {
    log.warn('Some requests took too long and were cut off');
    server.closeAllConnections();
  });
}

async function stopInOrder(server: Server | undefined): Promise<void> {
  stopEngagementSync();
  stopAccountChecks();
  stopUploadCleaning();
  const settled = stopPublicationRecovery();
  // Requests first: they still use the queues and the databases
  if (server) await finishRequests(server);
  // Waits for the jobs that are running
  await Promise.all([shutdownWorkers(), settled]);
  await mongoose.disconnect();
}

/**
 * Stop without losing anything. Returns whether everything finished in time. A post that was still
 * being sent then keeps its lease, and the next server asks what became of it.
 */
export async function shutDown(server: Server | undefined): Promise<boolean> {
  try {
    await within(shutdownConfig.totalMs, stopInOrder(server), 'Stopping');
    log.info('Everything is finished and closed');
    return true;
  } catch (error) {
    log.warn('Stopping took too long, so not everything finished', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return false;
  }
}
