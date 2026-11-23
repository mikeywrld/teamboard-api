import validator from 'validator';
import { createError } from './errorHandler.js';

export const VALID_STATUSES = ['todo', 'doing', 'review', 'done'];
export const VALID_PRIORITIES = ['low', 'medium', 'high'];

export function validateRegistrationInput(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!name || name.length > 100) {
    throw createError(400, 'VALIDATION_ERROR', 'Name is required (1-100 characters)');
  }
  if (!email || !validator.isEmail(email)) {
    throw createError(400, 'VALIDATION_ERROR', 'A valid email address is required');
  }
  if (!password || password.length < 6) {
    throw createError(400, 'VALIDATION_ERROR', 'Password must be at least 6 characters');
  }
  return { name, email, password };
}

export function validateLoginInput(body = {}) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !validator.isEmail(email) || !password) {
    throw createError(400, 'VALIDATION_ERROR', 'Valid email and password are required');
  }
  return { email, password };
}

export function validateProjectInput(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const description =
    body.description === undefined || body.description === null
      ? null
      : String(body.description).trim();

  if (!name || name.length > 120) {
    throw createError(400, 'VALIDATION_ERROR', 'Project name is required (1-120 characters)');
  }
  return { name, description };
}

export function validateTaskInput(body = {}, { partial = false } = {}) {
  const result = {};

  if (!partial || body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 120) {
      throw createError(400, 'VALIDATION_ERROR', 'Task title is required (1-120 characters)');
    }
    result.title = title;
  }

  if (body.description !== undefined) {
    result.description =
      body.description === null ? null : String(body.description).trim();
  } else if (!partial) {
    result.description = null;
  }

  if (body.priority !== undefined) {
    const priority = String(body.priority).toLowerCase();
    if (!VALID_PRIORITIES.includes(priority)) {
      throw createError(
        400,
        'VALIDATION_ERROR',
        `Priority must be one of: ${VALID_PRIORITIES.join(', ')}`
      );
    }
    result.priority = priority;
  } else if (!partial) {
    result.priority = 'medium';
  }

  if (body.status !== undefined) {
    const status = String(body.status).toLowerCase();
    if (!VALID_STATUSES.includes(status)) {
      throw createError(
        400,
        'VALIDATION_ERROR',
        `Status must be one of: ${VALID_STATUSES.join(', ')}`
      );
    }
    result.status = status;
  }

  if (body.dueDate !== undefined) {
    if (body.dueDate === null || body.dueDate === '') {
      result.dueDate = null;
    } else {
      const dueDateStr = String(body.dueDate).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr) || !validator.isISO8601(dueDateStr)) {
        throw createError(400, 'VALIDATION_ERROR', 'dueDate must be in YYYY-MM-DD format');
      }
      result.dueDate = dueDateStr;
    }
  } else if (!partial) {
    result.dueDate = null;
  }

  if (body.assigneeId !== undefined) {
    if (body.assigneeId === null || body.assigneeId === '') {
      result.assigneeId = null;
    } else {
      const numericAssignee = Number(body.assigneeId);
      if (!Number.isInteger(numericAssignee) || numericAssignee <= 0) {
        throw createError(400, 'VALIDATION_ERROR', 'assigneeId must be a valid user ID');
      }
      result.assigneeId = numericAssignee;
    }
  } else if (!partial) {
    result.assigneeId = null;
  }

  return result;
}
