import { Router } from 'express';
import { createError } from '../middleware/errorHandler.js';
import { requireProjectMember } from '../middleware/auth.js';
import { validateTaskInput, VALID_STATUSES } from '../middleware/validate.js';
import { logActivity } from '../services/activity.js';
import { serializeTask } from './projects.js';

async function loadAuthorizedTask(models, taskId, userId) {
  const numericTaskId = Number(taskId);
  if (!Number.isInteger(numericTaskId) || numericTaskId <= 0) {
    throw createError(404, 'TASK_NOT_FOUND', 'Task not found');
  }
  const task = await models.Task.findByPk(numericTaskId, {
    include: [
      { model: models.User, as: 'assignee', attributes: ['id', 'name', 'email'] },
      { model: models.User, as: 'creator', attributes: ['id', 'name', 'email'] },
      {
        model: models.Comment,
        as: 'comments',
        include: [{ model: models.User, as: 'author', attributes: ['id', 'name', 'email'] }]
      }
    ]
  });
  if (!task) {
    throw createError(404, 'TASK_NOT_FOUND', 'Task not found');
  }
  await requireProjectMember(models, task.projectId, userId);
  return task;
}

export function createTasksRouter({ models, authMiddleware, getIo }) {
  const router = Router();
  router.use(authMiddleware);

  // GET /api/v1/tasks/:id
  router.get('/:id', async (req, res, next) => {
    try {
      const task = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const serialized = serializeTask(task);
      const comments = (task.comments || []).map((c) => ({
        id: c.id,
        taskId: c.taskId,
        userId: c.userId,
        content: c.content,
        author: c.author
          ? { id: c.author.id, name: c.author.name, email: c.author.email }
          : { id: c.userId, name: 'Member', email: '' },
        createdAt: c.createdAt
      }));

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
      const task = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const updates = validateTaskInput(req.body, { partial: true });

      if (updates.assigneeId !== undefined && updates.assigneeId !== null) {
        const assigneeMember = await models.ProjectMember.findOne({
          where: { projectId: task.projectId, userId: updates.assigneeId }
        });
        if (!assigneeMember) {
          throw createError(
            400,
            'VALIDATION_ERROR',
            'Assignee must be a member of this project'
          );
        }
      }

      const changedFields = [];
      for (const key of ['title', 'description', 'priority', 'dueDate', 'assigneeId', 'status']) {
        if (updates[key] !== undefined && updates[key] !== task[key]) {
          changedFields.push(key);
          task[key] = updates[key];
        }
      }
      task.updatedAt = new Date();
      await task.save();

      const reloaded = await loadAuthorizedTask(models, task.id, req.user.id);
      const serialized = serializeTask(reloaded);
      const io = getIo?.();

      await logActivity(models, {
        projectId: task.projectId,
        userId: req.user.id,
        taskId: task.id,
        action: 'task_updated',
        detail:
          changedFields.length > 0
            ? `Updated "${task.title}" (${changedFields.join(', ')})`
            : `Updated "${task.title}"`,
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
      const task = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const nextStatus =
        typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : '';

      if (!VALID_STATUSES.includes(nextStatus)) {
        throw createError(
          400,
          'VALIDATION_ERROR',
          `status must be one of: ${VALID_STATUSES.join(', ')}`
        );
      }

      const fromStatus = task.status;
      task.status = nextStatus;
      task.updatedAt = new Date();
      await task.save();

      const reloaded = await loadAuthorizedTask(models, task.id, req.user.id);
      const serialized = serializeTask(reloaded);
      const io = getIo?.();

      await logActivity(models, {
        projectId: task.projectId,
        userId: req.user.id,
        taskId: task.id,
        action: 'task_moved',
        detail: `${fromStatus} -> ${task.status}`,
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
      const task = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const projectId = task.projectId;
      const taskId = task.id;
      const taskTitle = task.title;

      const t = await models.sequelize.transaction();
      try {
        await models.Comment.destroy({ where: { taskId }, transaction: t });
        await models.ActivityLog.update(
          { taskId: null },
          { where: { taskId }, transaction: t }
        );
        await task.destroy({ transaction: t });

        await logActivity(models, {
          projectId,
          userId: req.user.id,
          taskId: null,
          action: 'task_deleted',
          detail: `Deleted task "${taskTitle}"`,
          transaction: t
        });

        await t.commit();
      } catch (innerErr) {
        await t.rollback();
        throw innerErr;
      }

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
