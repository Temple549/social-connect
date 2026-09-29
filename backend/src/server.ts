import express,{Request, Response} from 'express';
import cors from 'cors';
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
import { ScheduledContentWorker } from './services/scheduled-content.worker';


const app = express();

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

app.use(express.json()); // Middleware to parse JSON request bodies
app.use(`/api/${env.API_VERSION}/auth`, authRouter);
app.use(`/api/${env.API_VERSION}/content`, contentRouter);
app.use(`/api/${env.API_VERSION}/content`, mediaRouter);
app.use(`/api/${env.API_VERSION}/social-accounts`, metaConnectRouter);
app.use(`/api/${env.API_VERSION}/content`, commentRouter);
app.use(`/api/${env.API_VERSION}/content`, insightsRouter);
app.use(`/api/${env.API_VERSION}/analytics`, analyticsRouter);
app.use(`/api/${env.API_VERSION}/campaigns`, campaignRouter);
app.use(`/api/${env.API_VERSION}`, publicationRouter);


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

app.use((error: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    // Log the full error for debugging
    console.error('Error occurred:', error);
    
    const statusCode =
        typeof error === 'object' &&
        error !== null &&
        'status' in error &&
        typeof error.status === 'number'
            ? error.status
            : 500;

    // Extract error message
    let message = 'Internal server error.';
    if (typeof error === 'object' && error !== null && 'message' in error) {
        message = String(error.message);
    }

    return res.status(statusCode).json({ message });
});
    

const startServer = async (): Promise<void> => {
    const scheduledContentWorker = new ScheduledContentWorker();
  try {
// Connect to the database
   await database();
    } catch (error) {
        console.error("Failed to connect to the database:", error);
        process.exit(1); // Exit the process with an error code
    }
    scheduledContentWorker.start();
    app.listen(env.PORT, () => {
    console.log("Social Connect API is running");
});
};

startServer();
