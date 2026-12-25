import jwt from 'jsonwebtoken';
import { createError } from './errorHandler.js';

export function getJwtSecret() {
  return process.env.JWT_SECRET || 'teamboard-dev-jwt-secret-msis207';
}

export function signUserToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export function createAuthMiddleware(getModels) {
  return async function authMiddleware(req, _res, next) {
    try {
      const header = req.headers.authorization || '';
      if (!header.startsWith('Bearer ')) {
        throw createError(401, 'UNAUTHORIZED', 'Missing or invalid authorization token');
      }
      const token = header.slice('Bearer '.length).trim();
      if (!token) {
        throw createError(401, 'UNAUTHORIZED', 'Missing authorization token');
      }

      let payload;
      try {
        payload = jwt.verify(token, getJwtSecret());
      } catch (_err) {
        throw createError(401, 'UNAUTHORIZED', 'Invalid or expired authorization token');
      }

      const models = getModels();
      const userId = Number(payload.sub);
      const user = await models.User.findById(userId);
      if (!user) {
        throw createError(401, 'UNAUTHORIZED', 'User account no longer exists');
      }

      req.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function requireProjectMember(models, projectId, userId) {
  const numericProjectId = Number(projectId);
  if (!Number.isInteger(numericProjectId) || numericProjectId <= 0) {
    throw createError(404, 'PROJECT_NOT_FOUND', 'Project not found');
  }
  const project = await models.Project.findById(numericProjectId);
  if (!project) {
    throw createError(404, 'PROJECT_NOT_FOUND', 'Project not found');
  }
  const membership = await models.ProjectMember.findOne(numericProjectId, Number(userId));
  if (!membership) {
    throw createError(403, 'FORBIDDEN', 'You are not a member of this project');
  }
  if (membership.status === 'pending') {
    throw createError(
      403,
      'PENDING_APPROVAL',
      'Your join request is awaiting verification from the project owner'
    );
  }
  const isOwner = membership.role === 'owner' || project.ownerId === Number(userId);
  return { project, membership, isOwner };
}
