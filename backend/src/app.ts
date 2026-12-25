import express, { Request, Response, Router } from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import env from './config/env';
import { healthController } from './controllers/health.controller';
import { swaggerSpec } from './config/swagger';
import { AuthorizationError, NotFoundError } from './errors';
import { errorHandler } from './middleware/error-handler.middleware';
import { requestLogger } from './middleware/request-logger.middleware';
import { securityHeaders } from './middleware/security.middleware';
import mobileRouter from './mobile/mobile.routes';
import analyticsRouter from './routes/analytics.routes';
import authRouter from './routes/auth.routes';
import calendarRouter from './routes/calendar.routes';
import campaignRouter from './routes/campaign.routes';
import commentRouter from './routes/comment.routes';
import contentRouter from './routes/content.routes';
import dashboardRouter from './routes/dashboard.routes';
import insightsRouter from './routes/insights.routes';
import jobsRouter from './routes/jobs.routes';
import mediaRouter from './routes/media.routes';
import metaConnectRouter from './routes/meta-connect.routes';
import notificationRouter from './routes/notification.routes';
import publicationRouter from './routes/publication.routes';
import workspaceRouter from './routes/workspace.routes';

/** Routers and where they are mounted below /api/v1. */
export const apiRouters: ReadonlyArray<readonly [path: string, router: Router]> = [
  ['/auth', authRouter],
  ['/workspace', workspaceRouter],
  ['/calendar', calendarRouter],
  ['/dashboard', dashboardRouter],
  ['/notifications', notificationRouter],
  ['/content', contentRouter],
  ['/content', mediaRouter],
  ['/social-accounts', metaConnectRouter],
  ['/content', commentRouter],
  ['/content', insightsRouter],
  ['/analytics', analyticsRouter],
  ['/campaigns', campaignRouter],
  ['', publicationRouter],
  ['/jobs', jobsRouter],
];

const app = express();

// Security headers - apply first
app.use(securityHeaders);

// Before logging: probes call this every few seconds
app.get('/health', healthController);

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
    
    callback(new AuthorizationError('This origin is not allowed.'));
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
for (const [path, router] of apiRouters) {
  app.use(`/api/${env.API_VERSION}${path}`, router);
}
app.use(`/api/${env.API_VERSION}/mobile`, mobileRouter);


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

// Unknown routes use the same error format as everything else
app.use((_req: Request, _res: Response, next) => next(new NotFoundError('This endpoint does not exist.')));

// Global error handler - uses centralized error model
app.use(errorHandler);

export default app;
