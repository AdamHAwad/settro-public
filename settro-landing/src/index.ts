import express from 'express';
import cors from 'cors';
import { config } from './config';
import { logger } from './lib/logger';
import { db } from './lib/db';
import webhookRoutes from './routes/webhooks';
import apiRoutes from './routes/api';
import authRoutes from './routes/auth';
import simulatorRoutes from './routes/simulator';
import wizardRoutes from './routes/wizard';
// Trigger rebuild for Resend package installation
import billingRoutes from './routes/billing';
import dashboardRoutes from './routes/dashboard';

const app = express();

// Middleware
// CORS - Allow frontend to make requests
const allowedOrigins = [
  'https://settro-frontend-production.up.railway.app',
  'https://settro.net',
  'https://www.settro.net',
  'http://localhost:5173', // Vite dev server
  'http://localhost:3000',
];
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging middleware
app.use((req, _res, next) => {
  logger.info({
    method: req.method,
    path: req.path,
    query: req.query,
  }, 'Incoming request');
  next();
});

// Routes
app.use('/webhook', webhookRoutes);
app.use('/api', apiRoutes);
app.use('/auth', authRoutes);
app.use('/api/simulator', simulatorRoutes);
app.use('/api/wizard', wizardRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/dashboard', dashboardRoutes);

// Root endpoint
app.get('/', (_req, res) => {
  res.json({
    name: 'Settro API',
    version: '1.0.0',
    status: 'operational',
  });
});

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({
    error: err,
    path: req.path,
    method: req.method,
  }, 'Unhandled error');

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: config.app.env === 'production' ? 'Internal server error' : err.message,
    },
  });
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM signal received: closing HTTP server');
  await db.close();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT signal received: closing HTTP server');
  await db.close();
  process.exit(0);
});

// Start server
const server = app.listen(config.app.port, () => {
  logger.info({
    port: config.app.port,
    env: config.app.env,
  }, 'Settro API server started');
});

export { app, server };
