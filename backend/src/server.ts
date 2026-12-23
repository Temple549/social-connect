import app from './app';
import database from './config/database';
import env from './config/env';
import { log } from './config/logger';
import { PasswordResetToken } from './models/PasswordResetToken';
import { initializeWorkers, shutdownWorkers } from './queues/init-workers';

const startServer = async (): Promise<void> => {
  try {
    // Connect to the database (required)
    await database();
    log.info('Connected to MongoDB successfully');
    
    await PasswordResetToken.createIndexes();
    log.info('Password reset indexes initialized');
    
    // Initialize background workers (optional - requires Redis)
    try {
      await initializeWorkers();
      log.info('Background job workers initialized');
    } catch (workerError) {
      log.warn('Failed to initialize background workers - Redis may not be available', {
        error: workerError instanceof Error ? workerError.message : String(workerError),
        note: 'Server will continue without background job processing. Scheduled publishing and sync jobs will not run.',
      });
    }
  } catch (error) {
    log.error("Failed to initialize the database", { 
      error: error instanceof Error ? error.message : String(error) 
    });
    process.exit(1); // Exit the process with an error code
  }
    
    app.listen(env.PORT, () => {
    log.info(`Social Connect API running on port ${env.PORT}`, { 
      nodeEnv: env.NODE_ENV,
      apiVersion: env.API_VERSION,
      apiDocsUrl: `http://localhost:${env.PORT}/api-docs`
    });
});
};

// Graceful shutdown handlers
const gracefulShutdown = async (signal: string): Promise<void> => {
  log.info(`${signal} signal received: closing server gracefully`);
  
  try {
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
