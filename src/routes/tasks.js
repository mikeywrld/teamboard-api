import { Router } from 'express';
import { createError } from '../middleware/errorHandler.js';
import { requireProjectMember } from '../middleware/auth.js';
import { validateTaskInput, VALID_STATUSES } from '../middleware/validate.js';
import { logActivity } from '../services/activity.js';
import { hydrateTasks } from './projects.js';

async function loadAuthorizedTask(models, taskId, userId) {
  const numericTaskId = Number(taskId);
  if (!Number.isInteger(numericTaskId) || numericTaskId <= 0) {
    throw createError(404, 'TASK_NOT_FOUND', 'Task not found');
  }
  const task = await models.Task.findById(numericTaskId);
  if (!task) {
    throw createError(404, 'TASK_NOT_FOUND', 'Task not found');
  }
  const auth = await requireProjectMember(models, task.projectId, userId);
  return { task, ...auth };
}

export function createTasksRouter({ getModels, authMiddleware, getIo }) {
  const router = Router();
  router.use(authMiddleware);

  // GET /api/v1/tasks/:id
  router.get('/:id', async (req, res, next) => {
    try {
      const models = getModels();
      const { task } = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const [[serialized], rawComments] = await Promise.all([
        hydrateTasks(models, [task]),
        models.Comment.findByTask(task.id)
      ]);
      const authors = await models.User.findByIds(rawComments.map((c) => c.userId));
      const authorMap = new Map(authors.map((u) => [u.id, u]));

      const comments = rawComments.map((c) => {
        const author = authorMap.get(c.userId);
        return {
          id: c.id,
          taskId: c.taskId,
          userId: c.userId,
          content: c.content,
          author: author
            ? { id: author.id, name: author.name, email: author.email }
            : { id: c.userId, name: 'Member', email: '' },
          createdAt: c.createdAt
        };
      });

      res.status(200).json({
        ...serialized,
        comments
      });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/v1/tasks/:id
  router.put('/:id', async (req, res, next) => {
    try {
      const models = getModels();
      const { task, isOwner } = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const updates = validateTaskInput(req.body, { partial: true });

      if (updates.status === 'done' && task.status !== 'done' && !isOwner) {
        throw createError(
          403,
          'OWNER_APPROVAL_REQUIRED',
          'Only the project owner can verify and move tasks to Done. Move this task to Review for owner approval.'
        );
      }

      if (updates.assigneeId !== undefined && updates.assigneeId !== null) {
        const assigneeMember = await models.ProjectMember.findOne(
          task.projectId,
          updates.assigneeId
        );
        if (!assigneeMember || assigneeMember.status === 'pending') {
          throw createError(
            400,
            'VALIDATION_ERROR',
            'Assignee must be an approved member of this project'
          );
        }
      }

      const changedFields = [];
      const patch = {};
      for (const key of ['title', 'description', 'priority', 'dueDate', 'assigneeId', 'status']) {
        if (updates[key] !== undefined && updates[key] !== task[key]) {
          changedFields.push(key);
          patch[key] = updates[key];
        }
      }

      const updatedDoc = await models.Task.updateById(task.id, patch);
      const doc = updatedDoc?.value ?? updatedDoc ?? { ...task, ...patch };
      const [serialized] = await hydrateTasks(models, [doc]);
      const io = getIo?.();

      await logActivity(models, {
        projectId: task.projectId,
        userId: req.user.id,
        taskId: task.id,
        action: 'task_updated',
        detail:
          changedFields.length > 0
            ? `Updated "${doc.title}" (${changedFields.join(', ')})`
            : `Updated "${doc.title}"`,
        io
      });

      if (io) {
        io.to(`project:${task.projectId}`).emit('task:updated', serialized);
      }

      res.status(200).json(serialized);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/v1/tasks/:id/status
  router.patch('/:id/status', async (req, res, next) => {
    try {
      const models = getModels();
      const { task, isOwner } = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const nextStatus =
        typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : '';

      if (!VALID_STATUSES.includes(nextStatus)) {
        throw createError(
          400,
          'VALIDATION_ERROR',
          `status must be one of: ${VALID_STATUSES.join(', ')}`
        );
      }

      if (nextStatus === 'done' && task.status !== 'done' && !isOwner) {
        throw createError(
          403,
          'OWNER_APPROVAL_REQUIRED',
          'Only the project owner can verify and move tasks to Done. Move this task to Review for owner approval.'
        );
      }

      const fromStatus = task.status;
      const updatedDoc = await models.Task.updateById(task.id, { status: nextStatus });
      const doc = updatedDoc?.value ?? updatedDoc ?? { ...task, status: nextStatus };
      const [serialized] = await hydrateTasks(models, [doc]);
      const io = getIo?.();

      const isOwnerApproval = isOwner && nextStatus === 'done' && fromStatus !== 'done';
      await logActivity(models, {
        projectId: task.projectId,
        userId: req.user.id,
        taskId: task.id,
        action: isOwnerApproval ? 'task_approved' : 'task_moved',
        detail: isOwnerApproval
          ? `Verified & approved "${doc.title}" (${fromStatus} -> done)`
          : `${fromStatus} -> ${nextStatus}`,
        io
      });

      if (io) {
        io.to(`project:${task.projectId}`).emit('task:moved', serialized);
      }

      res.status(200).json(serialized);
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/v1/tasks/:id
  router.delete('/:id', async (req, res, next) => {
    try {
      const models = getModels();
      const { task } = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const projectId = task.projectId;
      const taskId = task.id;
      const taskTitle = task.title;

      await models.Comment.deleteByTask(taskId);
      await models.ActivityLog.clearTaskRef(taskId);
      await models.Task.deleteById(taskId);

      await logActivity(models, {
        projectId,
        userId: req.user.id,
        taskId: null,
        action: 'task_deleted',
        detail: `Deleted task "${taskTitle}"`
      });

      const io = getIo?.();
      if (io) {
        io.to(`project:${projectId}`).emit('task:deleted', { id: taskId, projectId });
      }

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
