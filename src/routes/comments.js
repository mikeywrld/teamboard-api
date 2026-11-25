import { Router } from 'express';
import { createError } from '../middleware/errorHandler.js';
import { requireProjectMember } from '../middleware/auth.js';
import { logActivity } from '../services/activity.js';

export function createCommentsRouter({ getModels, authMiddleware, getIo }) {
  const router = Router({ mergeParams: true });
  router.use(authMiddleware);

  async function resolveAuthorizedTask(models, taskId, userId) {
    const numericId = Number(taskId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw createError(404, 'TASK_NOT_FOUND', 'Task not found');
    }
    const task = await models.Task.findById(numericId);
    if (!task) {
      throw createError(404, 'TASK_NOT_FOUND', 'Task not found');
    }
    await requireProjectMember(models, task.projectId, userId);
    return task;
  }

  // GET /api/v1/tasks/:id/comments
  router.get('/:id/comments', async (req, res, next) => {
    try {
      const models = getModels();
      const task = await resolveAuthorizedTask(models, req.params.id, req.user.id);
      const comments = await models.Comment.findByTask(task.id);
      const authors = await models.User.findByIds(comments.map((c) => c.userId));
      const authorMap = new Map(authors.map((u) => [u.id, u]));

      res.status(200).json(
        comments.map((c) => {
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
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/tasks/:id/comments
  router.post('/:id/comments', async (req, res, next) => {
    try {
      const models = getModels();
      const task = await resolveAuthorizedTask(models, req.params.id, req.user.id);
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (!content || content.length > 2000) {
        throw createError(400, 'VALIDATION_ERROR', 'Comment content is required (1-2000 characters)');
      }

      const comment = await models.Comment.create({
        taskId: task.id,
        userId: req.user.id,
        content,
        createdAt: new Date()
      });

      const payload = {
        id: comment.id,
        taskId: task.id,
        userId: req.user.id,
        content: comment.content,
        author: {
          id: req.user.id,
          name: req.user.name,
          email: req.user.email
        },
        createdAt: comment.createdAt
      };

      const io = getIo?.();
      await logActivity(models, {
        projectId: task.projectId,
        userId: req.user.id,
        taskId: task.id,
        action: 'comment_added',
        detail: `Commented on "${task.title}": ${content.slice(0, 80)}`,
        io
      });

      if (io) {
        io.to(`project:${task.projectId}`).emit('comment:added', {
          projectId: task.projectId,
          taskId: task.id,
          comment: payload
        });
      }

      res.status(201).json(payload);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
