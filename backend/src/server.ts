import express,{Request, Response} from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import database from './config/database';
import env from './config/env';
import authRouter from './routes/auth.routes';
import contentRouter from './routes/content.routes';
import mediaRouter from './routes/media.routes';
import metaConnectRouter from './routes/meta-connect.routes';
import commentRouter from './routes/comment.routes';
import insightsRouter from './routes/insights.routes';
import analyticsRouter from './routes/analytics.routes';
import campaignRouter from './routes/campaign.routes';
import publicationRouter from './routes/publication.routes';
import jobsRouter from './routes/jobs.routes';
import { initializeWorkers, shutdownWorkers } from './queues/init-workers';
import { securityHeaders } from './middleware/security.middleware';
import { errorHandler } from './middleware/error-handler.middleware';
import { requestLogger } from './middleware/request-logger.middleware';
import { log } from './config/logger';
import { swaggerSpec } from './config/swagger';
import { PasswordResetToken } from './models/PasswordResetToken';


const app = express();

// Security headers - apply first
app.use(securityHeaders);

// Request logging - after security headers
app.use(requestLogger);

// Enable CORS for all routes
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl)
    if (!origin) return callback(null, true);
    
    // In development, allow any localhost port
    if (env.NODE_ENV === 'development' && origin.startsWith('http://localhost:')) {
      return callback(null, true);
    }
    
    // In production, only allow the specific frontend URL
    if (origin === process.env.FRONTEND_URL) {
      return callback(null, true);
    }
    
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true
}));

// Request body parsing with size limits
app.use(express.json({ limit: '1mb' })); // Prevent large JSON payload DoS attacks
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// API Documentation - Swagger UI
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'Social Connect API Documentation',
}));

// OpenAPI JSON spec
app.get('/api-docs.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// API routes
app.use(`/api/${env.API_VERSION}/auth`, authRouter);
app.use(`/api/${env.API_VERSION}/content`, contentRouter);
app.use(`/api/${env.API_VERSION}/content`, mediaRouter);
app.use(`/api/${env.API_VERSION}/social-accounts`, metaConnectRouter);
app.use(`/api/${env.API_VERSION}/content`, commentRouter);
app.use(`/api/${env.API_VERSION}/content`, insightsRouter);
app.use(`/api/${env.API_VERSION}/analytics`, analyticsRouter);
app.use(`/api/${env.API_VERSION}/campaigns`, campaignRouter);
app.use(`/api/${env.API_VERSION}`, publicationRouter);
app.use(`/api/${env.API_VERSION}/jobs`, jobsRouter);


app
.route('/')
.get( (req: Request, res: Response) => {
    return res.send("Social Connect API is running");
})
.post((req:Request, res: Response) => {
    return res.send ('you made a POST request');
})
.put((req:Request, res: Response) => {
    return res.send ('you made a PUT request');
})

// Global error handler - uses centralized error model
app.use(errorHandler);
    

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
