import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../middleware/auth.js';

export function attachSocketServer(httpServer, { clientUrl, getModels }) {
  const parsedOrigins = (Array.isArray(clientUrl) ? clientUrl : String(clientUrl).split(','))
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const allowedOrigins = [...new Set([...parsedOrigins, 'http://localhost:5173', 'http://127.0.0.1:5173'])];

  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by Socket.IO CORS'));
      },
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE']
    }
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('UNAUTHORIZED'));
      }
      const payload = jwt.verify(token, getJwtSecret());
      socket.user = {
        id: Number(payload.sub),
        name: payload.name,
        email: payload.email
      };
      return next();
    } catch (_err) {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('project:join', async (projectId, ack) => {
      try {
        const models = getModels();
        const numericProjectId = Number(projectId);
        const membership = await models.ProjectMember.findOne(numericProjectId, socket.user.id);
        if (!membership || membership.status === 'pending') {
          if (typeof ack === 'function') ack({ ok: false, error: 'FORBIDDEN' });
          return;
        }
        await socket.join(`project:${numericProjectId}`);
        if (typeof ack === 'function') ack({ ok: true, room: `project:${numericProjectId}` });
      } catch (_err) {
        if (typeof ack === 'function') ack({ ok: false, error: 'INTERNAL_ERROR' });
      }
    });

    socket.on('project:leave', async (projectId) => {
      await socket.leave(`project:${Number(projectId)}`);
    });
  });

  return io;
}
