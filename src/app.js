import express from 'express';
import cors from 'cors';
import { connectAppDatabase } from './config/db.js';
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
  db = null,
  memory = false,
  seedDemo = false,
  verifyGoogleToken = null
} = {}) {
  const app = express();
  app.disable('x-powered-by');

  let mongoClient = null;
  let modelsInstance = db ? initModels(db) : null;
  let ioInstance = null;

  const getModels = () => modelsInstance;
  app.set('getModels', getModels);
  app.set('setIo', (io) => {
    ioInstance = io;
  });
  const getIo = () => ioInstance;

  let initPromise = null;
  const ensureInitialized = async () => {
    if (!initPromise) {
      initPromise = (async () => {
        if (!modelsInstance) {
          const conn = await connectAppDatabase({ memory });
          mongoClient = conn.client;
          modelsInstance = initModels(conn.db);
        }
        await modelsInstance.ensureIndexes();
        if (seedDemo || process.env.SEED_DEMO === 'true') {
          await ensureDemoSeed(modelsInstance);
        }
      })();
    }
    return initPromise;
  };
  app.set('ensureInitialized', ensureInitialized);
  app.set('closeDatabase', async () => {
    if (mongoClient) {
      await mongoClient.close();
      mongoClient = null;
    }
  });

  const allowedOrigins = (Array.isArray(clientUrl) ? clientUrl : String(clientUrl).split(','))
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        const error = new Error('Origin is not allowed');
        error.status = 403;
        error.code = 'CORS_FORBIDDEN';
        callback(error);
      }
    })
  );

  // Allow up to 4 MB JSON payloads ONLY on task attachment uploads; keep all other routes capped at 32 KB
  const attachmentJsonParser = express.json({ limit: '4mb' });
  const defaultJsonParser = express.json({ limit: '32kb' });
  app.use((req, res, next) => {
    if (req.method === 'POST' && /^\/api\/v1\/tasks\/\d+\/attachments\/?$/.test(req.path)) {
      return attachmentJsonParser(req, res, next);
    }
    return defaultJsonParser(req, res, next);
  });

  app.get('/', (_req, res) =>
    res.json({ message: 'Hello World from TeamBoard API' })
  );

  // Liveness check: DB readiness can be checked separately with npm run db:check.
  app.get('/api/v1/health', (_req, res) =>
    res.json({
      status: 'ok',
      service: 'teamboard-api',
      database: 'not-checked'
    })
  );

  app.use('/api/v1/docs', createDocsRouter());

  // Ensure MongoDB connection & indexes before handling API v1 business routes
  app.use('/api/v1', async (_req, _res, next) => {
    try {
      await ensureInitialized();
      next();
    } catch (err) {
      next(err);
    }
  });

  const authMiddleware = createAuthMiddleware(getModels);

  app.use('/api/v1/auth', createAuthRouter({ getModels, authMiddleware, verifyGoogleToken }));
  app.use('/api/v1/projects', createProjectsRouter({ getModels, authMiddleware, getIo }));
  app.use('/api/v1/tasks', createTasksRouter({ getModels, authMiddleware, getIo }));
  app.use('/api/v1/tasks', createCommentsRouter({ getModels, authMiddleware, getIo }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
