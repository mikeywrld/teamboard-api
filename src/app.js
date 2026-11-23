import express from 'express';
import cors from 'cors';
import { createAppDatabase } from './config/db.js';
import { initModels } from './models/index.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.js';
import { createProjectsRouter } from './routes/projects.js';
import { createTasksRouter } from './routes/tasks.js';
import { createCommentsRouter } from './routes/comments.js';
import { createDocsRouter } from './routes/docs.js';
import { ensureDemoSeed } from './services/seedData.js';

export function createApp({
  clientUrl = process.env.CLIENT_URL || 'http://localhost:5173',
  sequelize = null,
  storage = undefined,
  seedDemo = false
} = {}) {
  const app = express();
  app.disable('x-powered-by');

  const db = sequelize || createAppDatabase({ storage });
  const models = initModels(db);

  let ioInstance = null;
  app.set('models', models);
  app.set('setIo', (io) => {
    ioInstance = io;
  });
  const getIo = () => ioInstance;

  // Lazy one-time schema initialization for SQLite or when autoSync is enabled
  let initPromise = null;
  const ensureInitialized = async () => {
    if (!initPromise) {
      initPromise = (async () => {
        if (db.getDialect() === 'sqlite' || process.env.DB_AUTO_SYNC === 'true') {
          await db.sync();
          if (seedDemo) {
            await ensureDemoSeed(models);
          }
        }
      })();
    }
    return initPromise;
  };
  app.set('ensureInitialized', ensureInitialized);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || origin === clientUrl) return callback(null, true);
        const error = new Error('Origin is not allowed');
        error.status = 403;
        error.code = 'CORS_FORBIDDEN';
        callback(error);
      }
    })
  );

  app.use(express.json({ limit: '32kb' }));

  app.get('/', (_req, res) =>
    res.json({ message: 'Hello World from TeamBoard API' })
  );

  // Liveness only: DB readiness is checked separately with npm run db:check.
  app.get('/api/v1/health', (_req, res) =>
    res.json({
      status: 'ok',
      service: 'teamboard-api',
      database: 'not-checked'
    })
  );

  app.use('/api/v1/docs', createDocsRouter());

  // Ensure DB tables exist before handling API v1 resource routes
  app.use('/api/v1', async (_req, _res, next) => {
    try {
      await ensureInitialized();
      next();
    } catch (err) {
      next(err);
    }
  });

  const authMiddleware = createAuthMiddleware(models);

  app.use('/api/v1/auth', createAuthRouter({ models, authMiddleware }));
  app.use('/api/v1/projects', createProjectsRouter({ models, authMiddleware, getIo }));
  app.use('/api/v1/tasks', createTasksRouter({ models, authMiddleware, getIo }));
  app.use('/api/v1/tasks', createCommentsRouter({ models, authMiddleware, getIo }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
