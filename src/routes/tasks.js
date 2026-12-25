import { Router } from 'express';
import { createError } from '../middleware/errorHandler.js';
import { requireProjectMember } from '../middleware/auth.js';
import {
  validateTaskInput,
  validateAttachmentInput,
  VALID_STATUSES
} from '../middleware/validate.js';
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
      const [[serialized], rawComments, rawAttachments] = await Promise.all([
        hydrateTasks(models, [task]),
        models.Comment.findByTask(task.id),
        models.Attachment ? models.Attachment.findByTask(task.id) : Promise.resolve([])
      ]);
      const authors = await models.User.findByIds([
        ...rawComments.map((c) => c.userId),
        ...rawAttachments.map((a) => a.uploaderId)
      ]);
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

      const attachments = rawAttachments.map((a) => {
        const uploader = authorMap.get(a.uploaderId);
        return {
          id: a.id,
          taskId: a.taskId,
          filename: a.filename,
          mimeType: a.mimeType,
          size: a.size,
          dataUrl: a.dataUrl,
          uploader: uploader
            ? { id: uploader.id, name: uploader.name, email: uploader.email }
            : { id: a.uploaderId, name: 'Member', email: '' },
          createdAt: a.createdAt
        };
      });

      res.status(200).json({
        ...serialized,
        comments,
        attachments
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
      for (const key of [
        'title',
        'description',
        'priority',
        'dueDate',
        'assigneeId',
        'status',
        'labels',
        'subtasks'
      ]) {
        if (updates[key] !== undefined) {
          const prevVal = task[key];
          const isDiff =
            Array.isArray(updates[key]) || Array.isArray(prevVal)
              ? JSON.stringify(updates[key]) !== JSON.stringify(prevVal || [])
              : updates[key] !== prevVal;
          if (isDiff) {
            changedFields.push(key);
            patch[key] = updates[key];
          }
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
      if (models.Attachment) {
        await models.Attachment.deleteByTask(taskId);
      }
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

  // GET /api/v1/tasks/:id/attachments
  router.get('/:id/attachments', async (req, res, next) => {
    try {
      const models = getModels();
      const { task } = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const raw = await models.Attachment.findByTask(task.id);
      const uploaders = await models.User.findByIds(raw.map((a) => a.uploaderId));
      const uploaderMap = new Map(uploaders.map((u) => [u.id, u]));

      res.status(200).json(
        raw.map((a) => {
          const u = uploaderMap.get(a.uploaderId);
          return {
            id: a.id,
            taskId: a.taskId,
            filename: a.filename,
            mimeType: a.mimeType,
            size: a.size,
            dataUrl: a.dataUrl,
            uploader: u ? { id: u.id, name: u.name, email: u.email } : { id: a.uploaderId, name: 'Member', email: '' },
            createdAt: a.createdAt
          };
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/tasks/:id/attachments
  router.post('/:id/attachments', async (req, res, next) => {
    try {
      const models = getModels();
      const { task } = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const input = validateAttachmentInput(req.body);

      const created = await models.Attachment.create({
        taskId: task.id,
        projectId: task.projectId,
        uploaderId: req.user.id,
        filename: input.filename,
        mimeType: input.mimeType,
        size: input.size,
        dataUrl: input.dataUrl,
        createdAt: new Date()
      });

      const io = getIo?.();
      await logActivity(models, {
        projectId: task.projectId,
        userId: req.user.id,
        taskId: task.id,
        action: 'attachment_added',
        detail: `Attached "${created.filename}" to "${task.title}"`,
        io
      });
      if (io) {
        io.to(`project:${task.projectId}`).emit('task:updated', { id: task.id, projectId: task.projectId });
      }

      res.status(201).json({
        id: created.id,
        taskId: created.taskId,
        filename: created.filename,
        mimeType: created.mimeType,
        size: created.size,
        dataUrl: created.dataUrl,
        uploader: { id: req.user.id, name: req.user.name, email: req.user.email },
        createdAt: created.createdAt
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/v1/tasks/:id/attachments/:attachmentId
  router.delete('/:id/attachments/:attachmentId', async (req, res, next) => {
    try {
      const models = getModels();
      const { task } = await loadAuthorizedTask(models, req.params.id, req.user.id);
      const attId = Number(req.params.attachmentId);
      const existing = await models.Attachment.findById(attId);
      if (!existing || existing.taskId !== task.id) {
        throw createError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
      }

      await models.Attachment.deleteById(attId);
      const io = getIo?.();
      await logActivity(models, {
        projectId: task.projectId,
        userId: req.user.id,
        taskId: task.id,
        action: 'attachment_deleted',
        detail: `Removed attachment "${existing.filename}"`,
        io
      });
      if (io) {
        io.to(`project:${task.projectId}`).emit('task:updated', { id: task.id, projectId: task.projectId });
      }

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
