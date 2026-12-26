import app from './app';
import database from './config/database';
import env from './config/env';
import { log } from './config/logger';
import { PasswordResetToken } from './models/PasswordResetToken';
import { initializeWorkers, shutdownWorkers } from './queues/init-workers';
import { startAccountChecks, stopAccountChecks } from './services/account-check.service';
import { startEngagementSync, stopEngagementSync } from './services/engagement-sync.service';
import { startUploadCleaning, stopUploadCleaning } from './services/video-upload.service';
import { startPublicationRecovery, stopPublicationRecovery } from './services/publication-recovery.service';

const WORKER_RETRY_MS = 30_000;

/** Start the queue workers, trying again until Redis is reachable. */
const startWorkers = async (): Promise<void> => {
  try {
    await initializeWorkers();
  } catch (error) {
    log.warn('Background workers could not start. Trying again shortly.', {
      error: error instanceof Error ? error.message : String(error),
    });
    setTimeout(() => void startWorkers(), WORKER_RETRY_MS).unref();
  }
};

const startServer = async (): Promise<void> => {
  try {
    // Connect to the database (required)
    await database();
    log.info('Connected to MongoDB successfully');
    
    await PasswordResetToken.createIndexes();
    log.info('Password reset indexes initialized');
    
  } catch (error) {
    log.error("Failed to initialize the database", { 
      error: error instanceof Error ? error.message : String(error) 
    });
    process.exit(1); // Exit the process with an error code
  }


  app.listen(env.PORT, (error?: Error) => {
    if (error) {
      // Otherwise this process would publish in the background without serving the API.
      log.error('The API could not start', { port: env.PORT, error: error.message });
      process.exit(1);
    }
    log.info(`Social Connect API running on port ${env.PORT}`, {
      nodeEnv: env.NODE_ENV,
      apiVersion: env.API_VERSION,
      apiDocsUrl: `http://localhost:${env.PORT}/api-docs`,
    });

    // None of these needs Redis to be up yet: workers start once it answers, and until then
    // recovery keeps track of what is due.
    void startWorkers();
    startPublicationRecovery();
    startEngagementSync();
    startAccountChecks();
    startUploadCleaning();
  });
};

// Graceful shutdown handlers
const gracefulShutdown = async (signal: string): Promise<void> => {
  log.info(`${signal} signal received: closing server gracefully`);
  
  try {
    stopPublicationRecovery();
    stopEngagementSync();
    stopAccountChecks();
    stopUploadCleaning();
    // Try to shutdown workers gracefully (may not be initialized if Redis wasn't available)
    try {
      await shutdownWorkers();
    } catch (shutdownError) {
      log.warn('Error during worker shutdown (may not have been initialized)', {
        error: shutdownError instanceof Error ? shutdownError.message : String(shutdownError),
      });
    }
    
    log.info('Server shutdown complete');
    process.exit(0);
  } catch (error) {
    log.error('Error during shutdown', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

startServer();
