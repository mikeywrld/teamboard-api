import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createError } from '../middleware/errorHandler.js';
import { signUserToken } from '../middleware/auth.js';
import { validateRegistrationInput, validateLoginInput } from '../middleware/validate.js';

async function defaultVerifyGoogleIdToken(idToken, expectedClientId) {
  if (!expectedClientId) {
    throw createError(
      503,
      'GOOGLE_AUTH_NOT_CONFIGURED',
      'Google Sign-In is not configured on the server (missing GOOGLE_CLIENT_ID)'
    );
  }

  let response;
  try {
    response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
    );
  } catch (_err) {
    throw createError(502, 'GOOGLE_VERIFY_FAILED', 'Unable to verify Google token at this time');
  }

  if (!response.ok) {
    throw createError(401, 'UNAUTHORIZED', 'Invalid or expired Google credential');
  }

  const payload = await response.json();
  if (payload.aud !== expectedClientId) {
    throw createError(401, 'UNAUTHORIZED', 'Google token audience mismatch');
  }

  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!payload.email || !emailVerified) {
    throw createError(401, 'UNAUTHORIZED', 'Google account email is not verified');
  }

  return {
    email: String(payload.email).trim().toLowerCase(),
    name: String(payload.name || payload.email.split('@')[0]).trim().slice(0, 100),
    googleSub: payload.sub || null
  };
}

export function createAuthRouter({ getModels, authMiddleware, verifyGoogleToken = null }) {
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

  // POST /api/v1/auth/google
  router.post('/google', async (req, res, next) => {
    try {
      const models = getModels();
      const credential =
        typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
      if (!credential) {
        throw createError(400, 'VALIDATION_ERROR', 'Google credential token is required');
      }

      const verifier = verifyGoogleToken || defaultVerifyGoogleIdToken;
      const profile = await verifier(credential, process.env.GOOGLE_CLIENT_ID || '');

      let user = await models.User.findByEmail(profile.email);
      if (!user) {
        const randomSecret = crypto.randomBytes(32).toString('hex');
        const passwordHash = await bcrypt.hash(randomSecret, 10);
        user = await models.User.create({
          name: profile.name,
          email: profile.email,
          passwordHash,
          createdAt: new Date()
        });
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
