import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createError } from '../middleware/errorHandler.js';
import { signUserToken } from '../middleware/auth.js';
import { validateRegistrationInput, validateLoginInput } from '../middleware/validate.js';

export function createAuthRouter({ getModels, authMiddleware }) {
  const router = Router();

  // POST /api/v1/auth/register
  router.post('/register', async (req, res, next) => {
    try {
      const models = getModels();
      const { name, email, password } = validateRegistrationInput(req.body);

      const existing = await models.User.findByEmail(email);
      if (existing) {
        throw createError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const user = await models.User.create({
        name,
        email,
        passwordHash,
        createdAt: new Date()
      });

      const publicUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt
      };
      const token = signUserToken(publicUser);

      res.status(201).json({
        ...publicUser,
        token,
        user: publicUser
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/auth/login
  router.post('/login', async (req, res, next) => {
    try {
      const models = getModels();
      const { email, password } = validateLoginInput(req.body);

      const user = await models.User.findByEmail(email);
      if (!user) {
        throw createError(401, 'UNAUTHORIZED', 'Invalid email or password');
      }

      const validPassword = await bcrypt.compare(password, user.passwordHash);
      if (!validPassword) {
        throw createError(401, 'UNAUTHORIZED', 'Invalid email or password');
      }

      const publicUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt
      };
      const token = signUserToken(publicUser);

      res.status(200).json({
        token,
        user: publicUser
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/auth/me
  router.get('/me', authMiddleware, async (req, res) => {
    res.status(200).json({
      ...req.user,
      user: req.user
    });
  });

  return router;
}
