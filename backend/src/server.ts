import type { Server } from 'node:http';
import app from './app';
import database from './config/database';
import env from './config/env';
import { log } from './config/logger';
import { PasswordResetToken } from './models/PasswordResetToken';
import { initializeWorkers } from './queues/init-workers';
import { startAccountChecks } from './services/account-check.service';
import { startEngagementSync } from './services/engagement-sync.service';
import { reportBeforeEnding, startErrorReports } from './services/error-report.service';
import { startPublicationRecovery } from './services/publication-recovery.service';
import { startUploadCleaning } from './services/video-upload.service';
import { shutDown } from './shutdown';
import { APP_NAME } from './contracts';

const WORKER_RETRY_MS = 30_000;

let server: Server | undefined;
let isEnding = false;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Nothing can go on after this. The web host starts the server again. */
async function endWith(message: string, error: unknown): Promise<void> {
  log.error(message, { error: messageOf(error), stack: error instanceof Error ? error.stack : undefined });
  if (isEnding) return;
  isEnding = true;
  await reportBeforeEnding();
  process.exit(1);
}

/** Start the queue workers, trying again until Redis is reachable. */
const startWorkers = async (): Promise<void> => {
  if (isEnding) return;
  try {
    await initializeWorkers();
  } catch (error) {
    log.warn('Background workers could not start. Trying again shortly.', { error: messageOf(error) });
    setTimeout(() => void startWorkers(), WORKER_RETRY_MS).unref();
  }
};

const startServer = async (): Promise<void> => {
  startErrorReports();
  try {
    await database();
    await PasswordResetToken.createIndexes();
  } catch (error) {
    await endWith('The database could not be prepared', error);
    return;
  }

  server = app.listen(env.PORT, (error?: Error) => {
    if (error) {
      // Otherwise this process would publish in the background without serving the API.
      void endWith(`The API could not start on port ${env.PORT}`, error);
      return;
    }
    log.info(`${APP_NAME} API running on port ${env.PORT}`, { nodeEnv: env.NODE_ENV, apiVersion: env.API_VERSION });

    // None of these needs Redis to be up yet: workers start once it answers, and until then
    // recovery keeps track of what is due.
    void startWorkers();
    startPublicationRecovery();
    startEngagementSync();
    startAccountChecks();
    startUploadCleaning();
  });
};

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (isEnding) return;
    isEnding = true;
    log.info(`${signal} received: finishing what is running`);
    void shutDown(server).then((isFinished) => process.exit(isFinished ? 0 : 1));
  });
}
process.on('uncaughtException', (error) => void endWith('The server stopped after an unexpected error', error));
process.on('unhandledRejection', (error) => void endWith('The server stopped after an unexpected error', error));

void startServer();
