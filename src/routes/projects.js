import { Router } from 'express';
import crypto from 'node:crypto';
import { createError } from '../middleware/errorHandler.js';
import { requireProjectMember } from '../middleware/auth.js';
import {
  validateProjectInput,
  validateTaskInput,
  VALID_STATUSES,
  VALID_PRIORITIES
} from '../middleware/validate.js';
import { logActivity, computeDueAlert } from '../services/activity.js';
import { askProjectAssistant } from '../services/assistant.js';

function generateJoinCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `TB-${suffix}`;
}

async function createUniqueJoinCode(models) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateJoinCode();
    const existing = await models.Project.findByJoinCode(code);
    if (!existing) return code;
  }
  return `TB-${Date.now().toString(36).toUpperCase()}`;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeTask(
  task,
  { assignee = null, creator = null, commentCount = 0, attachmentCount = 0 } = {}
) {
  return {
    id: task.id,
    projectId: task.projectId,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate || null,
    dueAlert: computeDueAlert(task.dueDate, task.status),
    assigneeId: task.assigneeId ?? null,
    assignee: assignee
      ? { id: assignee.id, name: assignee.name, email: assignee.email }
      : null,
    labels: Array.isArray(task.labels) ? task.labels : [],
    subtasks: Array.isArray(task.subtasks) ? task.subtasks : [],
    createdBy: task.createdBy,
    creator: creator
      ? { id: creator.id, name: creator.name, email: creator.email }
      : null,
    commentCount: Number(commentCount || 0),
    attachmentCount: Number(attachmentCount || 0),
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  };
}

export async function hydrateTasks(models, tasks = []) {
  if (tasks.length === 0) return [];
  const userIds = [
    ...tasks.map((t) => t.assigneeId).filter(Boolean),
    ...tasks.map((t) => t.createdBy).filter(Boolean)
  ];
  const taskIds = tasks.map((t) => t.id);

  const [users, comments, attachmentCounts] = await Promise.all([
    models.User.findByIds(userIds),
    models.Comment.findByTaskIds(taskIds),
    models.Attachment ? models.Attachment.countByTaskIds(taskIds) : Promise.resolve(new Map())
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const commentCounts = new Map();
  for (const c of comments) {
    commentCounts.set(c.taskId, (commentCounts.get(c.taskId) || 0) + 1);
  }

  return tasks.map((t) =>
    serializeTask(t, {
      assignee: t.assigneeId ? userMap.get(t.assigneeId) || null : null,
      creator: userMap.get(t.createdBy) || null,
      commentCount: commentCounts.get(t.id) || 0,
      attachmentCount: attachmentCounts.get(t.id) || 0
    })
  );
}

export function createProjectsRouter({ getModels, authMiddleware, getIo }) {
  const router = Router();
  router.use(authMiddleware);

  // GET /api/v1/projects
  router.get('/', async (req, res, next) => {
    try {
      const models = getModels();
      const memberships = await models.ProjectMember.findByUser(req.user.id);
      if (memberships.length === 0) {
        return res.status(200).json([]);
      }

      const projects = await models.Project.findByIds(memberships.map((m) => m.projectId));
      const projectMap = new Map(projects.map((p) => [p.id, p]));
      const owners = await models.User.findByIds(projects.map((p) => p.ownerId));
      const ownerMap = new Map(owners.map((u) => [u.id, u]));

      const items = await Promise.all(
        memberships
          .filter((m) => projectMap.has(m.projectId))
          .map(async (m) => {
            const p = projectMap.get(m.projectId);
            const owner = ownerMap.get(p.ownerId);
            const isOwner = m.role === 'owner' || p.ownerId === req.user.id;
            const [memberCount, pendingCount, taskCount, doneCount] = await Promise.all([
              models.ProjectMember.countByProject(p.id),
              isOwner ? models.ProjectMember.countPendingByProject(p.id) : Promise.resolve(0),
              models.Task.count({ projectId: p.id }),
              models.Task.count({ projectId: p.id, status: 'done' })
            ]);
            return {
              id: p.id,
              name: p.name,
              description: p.description,
              joinCode: p.joinCode,
              ownerId: p.ownerId,
              owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : null,
              role: m.role,
              membershipStatus: m.status || 'approved',
              joinedAt: m.joinedAt,
              memberCount,
              pendingCount,
              taskCount,
              doneCount,
              createdAt: p.createdAt
            };
          })
      );

      res.status(200).json(items);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/projects
  router.post('/', async (req, res, next) => {
    try {
      const models = getModels();
      const { name, description } = validateProjectInput(req.body);
      const joinCode = await createUniqueJoinCode(models);

      const project = await models.Project.create({
        name,
        description,
        joinCode,
        ownerId: req.user.id,
        createdAt: new Date()
      });

      await models.ProjectMember.create({
        projectId: project.id,
        userId: req.user.id,
        role: 'owner',
        status: 'approved',
        joinedAt: new Date()
      });

      await logActivity(models, {
        projectId: project.id,
        userId: req.user.id,
        action: 'project_created',
        detail: `Created project "${project.name}"`
      });

      res.status(201).json({
        id: project.id,
        name: project.name,
        description: project.description,
        joinCode: project.joinCode,
        ownerId: project.ownerId,
        owner: { id: req.user.id, name: req.user.name, email: req.user.email },
        role: 'owner',
        membershipStatus: 'approved',
        memberCount: 1,
        pendingCount: 0,
        taskCount: 0,
        doneCount: 0,
        createdAt: project.createdAt
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/projects/join
  router.post('/join', async (req, res, next) => {
    try {
      const models = getModels();
      const rawCode =
        typeof req.body?.joinCode === 'string' ? req.body.joinCode.trim().toUpperCase() : '';
      if (!rawCode) {
        throw createError(400, 'VALIDATION_ERROR', 'joinCode is required');
      }

      const project = await models.Project.findByJoinCode(rawCode);
      if (!project) {
        throw createError(404, 'PROJECT_NOT_FOUND', 'No project found with that join code');
      }

      let membership = await models.ProjectMember.findOne(project.id, req.user.id);
      if (!membership) {
        membership = await models.ProjectMember.create({
          projectId: project.id,
          userId: req.user.id,
          role: 'member',
          status: 'pending',
          joinedAt: new Date()
        });

        const io = getIo?.();
        await logActivity(models, {
          projectId: project.id,
          userId: req.user.id,
          action: 'member_requested',
          detail: `${req.user.name} requested to join the project (awaiting owner approval)`,
          io
        });
        if (io) {
          io.to(`project:${project.id}`).emit('member:updated', {
            projectId: project.id,
            userId: req.user.id,
            status: 'pending'
          });
        }
      }

      const [owner, memberCount, taskCount, doneCount] = await Promise.all([
        models.User.findById(project.ownerId),
        models.ProjectMember.countByProject(project.id),
        models.Task.count({ projectId: project.id }),
        models.Task.count({ projectId: project.id, status: 'done' })
      ]);

      res.status(200).json({
        id: project.id,
        name: project.name,
        description: project.description,
        joinCode: project.joinCode,
        ownerId: project.ownerId,
        owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : null,
        role: membership.role,
        membershipStatus: membership.status || 'approved',
        joinedAt: membership.joinedAt,
        memberCount,
        taskCount,
        doneCount,
        createdAt: project.createdAt
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id
  router.get('/:id', async (req, res, next) => {
    try {
      const models = getModels();
      const { project, membership } = await requireProjectMember(models, req.params.id, req.user.id);
      const [owner, memberCount, taskCount, doneCount] = await Promise.all([
        models.User.findById(project.ownerId),
        models.ProjectMember.countByProject(project.id),
        models.Task.count({ projectId: project.id }),
        models.Task.count({ projectId: project.id, status: 'done' })
      ]);

      res.status(200).json({
        id: project.id,
        name: project.name,
        description: project.description,
        joinCode: project.joinCode,
        ownerId: project.ownerId,
        owner: owner ? { id: owner.id, name: owner.name, email: owner.email } : null,
        role: membership.role,
        joinedAt: membership.joinedAt,
        memberCount,
        taskCount,
        doneCount,
        createdAt: project.createdAt
      });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/v1/projects/:id (Owner only: update name & description)
  router.put('/:id', async (req, res, next) => {
    try {
      const models = getModels();
      const { project, isOwner } = await requireProjectMember(models, req.params.id, req.user.id);
      if (!isOwner) {
        throw createError(403, 'FORBIDDEN', 'Only the project owner can edit project settings');
      }
      const { name, description } = validateProjectInput(req.body);
      const updatedDoc = await models.Project.updateById(project.id, { name, description });
      const doc = updatedDoc?.value ?? updatedDoc ?? { ...project, name, description };
      const io = getIo?.();

      await logActivity(models, {
        projectId: project.id,
        userId: req.user.id,
        action: 'project_updated',
        detail: `Updated project settings ("${doc.name}")`,
        io
      });
      if (io) {
        io.to(`project:${project.id}`).emit('project:updated', {
          id: doc.id,
          name: doc.name,
          description: doc.description
        });
      }

      res.status(200).json({
        id: doc.id,
        name: doc.name,
        description: doc.description,
        joinCode: doc.joinCode,
        ownerId: doc.ownerId,
        role: 'owner',
        createdAt: doc.createdAt
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/v1/projects/:id
  router.delete('/:id', async (req, res, next) => {
    try {
      const models = getModels();
      const { project, membership } = await requireProjectMember(models, req.params.id, req.user.id);
      if (membership.role !== 'owner' && project.ownerId !== req.user.id) {
        throw createError(403, 'FORBIDDEN', 'Only the project owner can delete this project');
      }

      const tasks = await models.Task.findByProject(project.id);
      const taskIds = tasks.map((t) => t.id);

      if (taskIds.length > 0) {
        await models.Comment.deleteByTaskIds(taskIds);
      }
      if (models.Attachment) {
        await models.Attachment.deleteByProject(project.id);
      }
      await models.ActivityLog.deleteByProject(project.id);
      await models.Task.deleteByProject(project.id);
      await models.ProjectMember.deleteByProject(project.id);
      await models.Project.deleteById(project.id);

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id/members
  router.get('/:id/members', async (req, res, next) => {
    try {
      const models = getModels();
      const { project, isOwner } = await requireProjectMember(models, req.params.id, req.user.id);
      const memberships = isOwner
        ? await models.ProjectMember.findByProject(project.id)
        : await models.ProjectMember.findApprovedByProject(project.id);
      const users = await models.User.findByIds(memberships.map((m) => m.userId));
      const userMap = new Map(users.map((u) => [u.id, u]));

      res.status(200).json(
        memberships.map((m) => {
          const u = userMap.get(m.userId);
          return {
            id: u?.id ?? m.userId,
            userId: m.userId,
            name: u?.name ?? 'Unknown',
            email: u?.email ?? '',
            role: m.role,
            status: m.status || 'approved',
            joinedAt: m.joinedAt
          };
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/v1/projects/:id/members/:userId/approve (Owner only)
  router.patch('/:id/members/:userId/approve', async (req, res, next) => {
    try {
      const models = getModels();
      const { project, isOwner } = await requireProjectMember(models, req.params.id, req.user.id);
      if (!isOwner) {
        throw createError(403, 'FORBIDDEN', 'Only the project owner can approve join requests');
      }
      const targetUserId = Number(req.params.userId);
      const existing = await models.ProjectMember.findOne(project.id, targetUserId);
      if (!existing) {
        throw createError(404, 'MEMBER_NOT_FOUND', 'Membership request not found');
      }

      const approved = await models.ProjectMember.approve(project.id, targetUserId);
      const targetUser = await models.User.findById(targetUserId);
      const io = getIo?.();

      await logActivity(models, {
        projectId: project.id,
        userId: req.user.id,
        action: 'member_approved',
        detail: `Approved ${targetUser?.name || `user #${targetUserId}`} to join the project`,
        io
      });
      if (io) {
        io.to(`project:${project.id}`).emit('member:updated', {
          projectId: project.id,
          userId: targetUserId,
          status: 'approved'
        });
      }

      res.status(200).json({
        id: targetUser?.id ?? targetUserId,
        userId: targetUserId,
        name: targetUser?.name ?? 'Unknown',
        email: targetUser?.email ?? '',
        role: approved.role,
        status: approved.status || 'approved',
        joinedAt: approved.joinedAt
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/v1/projects/:id/members/:userId (Owner only: reject pending or remove member)
  router.delete('/:id/members/:userId', async (req, res, next) => {
    try {
      const models = getModels();
      const { project, isOwner } = await requireProjectMember(models, req.params.id, req.user.id);
      if (!isOwner) {
        throw createError(403, 'FORBIDDEN', 'Only the project owner can reject or remove members');
      }
      const targetUserId = Number(req.params.userId);
      if (targetUserId === project.ownerId) {
        throw createError(400, 'VALIDATION_ERROR', 'Project owner cannot be removed');
      }
      const existing = await models.ProjectMember.findOne(project.id, targetUserId);
      if (!existing) {
        throw createError(404, 'MEMBER_NOT_FOUND', 'Member not found');
      }

      const wasPending = existing.status === 'pending';
      await models.ProjectMember.remove(project.id, targetUserId);
      const targetUser = await models.User.findById(targetUserId);
      const io = getIo?.();

      await logActivity(models, {
        projectId: project.id,
        userId: req.user.id,
        action: wasPending ? 'member_rejected' : 'member_removed',
        detail: wasPending
          ? `Rejected join request from ${targetUser?.name || `user #${targetUserId}`}`
          : `Removed ${targetUser?.name || `user #${targetUserId}`} from the project`,
        io
      });
      if (io) {
        io.to(`project:${project.id}`).emit('member:updated', {
          projectId: project.id,
          userId: targetUserId,
          status: 'removed'
        });
      }

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id/tasks
  router.get('/:id/tasks', async (req, res, next) => {
    try {
      const models = getModels();
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);

      const filter = { projectId: project.id };

      if (req.query.status) {
        const status = String(req.query.status).toLowerCase();
        if (!VALID_STATUSES.includes(status)) {
          throw createError(400, 'VALIDATION_ERROR', `Invalid status filter: ${status}`);
        }
        filter.status = status;
      }

      if (req.query.priority) {
        const priority = String(req.query.priority).toLowerCase();
        if (!VALID_PRIORITIES.includes(priority)) {
          throw createError(400, 'VALIDATION_ERROR', `Invalid priority filter: ${priority}`);
        }
        filter.priority = priority;
      }

      if (req.query.assignee !== undefined && req.query.assignee !== '') {
        if (req.query.assignee === 'unassigned') {
          filter.assigneeId = null;
        } else {
          const assigneeId = Number(req.query.assignee);
          if (!Number.isInteger(assigneeId) || assigneeId <= 0) {
            throw createError(400, 'VALIDATION_ERROR', 'Invalid assignee filter');
          }
          filter.assigneeId = assigneeId;
        }
      }

      if (req.query.label && String(req.query.label).trim()) {
        filter.labels = String(req.query.label).trim();
      }

      if (req.query.q && String(req.query.q).trim()) {
        const regex = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
        filter.$or = [{ title: regex }, { description: regex }, { labels: regex }];
      }

      const sortParam = String(req.query.sort || '-created-at').toLowerCase();
      const sortMap = {
        'due-date': { dueDate: 1, id: 1 },
        '-due-date': { dueDate: -1, id: -1 },
        'created-at': { createdAt: 1, id: 1 },
        '-created-at': { createdAt: -1, id: -1 },
        'priority': { priority: 1, id: -1 },
        '-priority': { priority: -1, id: -1 },
        'title': { title: 1, id: 1 },
        '-title': { title: -1, id: -1 }
      };
      const sortSpec = sortMap[sortParam];
      if (!sortSpec) {
        throw createError(
          400,
          'VALIDATION_ERROR',
          'sort must be one of: due-date, -due-date, created-at, -created-at, priority, -priority, title, -title'
        );
      }

      const page = Math.max(1, Number(req.query.page || 1));
      const rawPerPage = Number(req.query['per-page'] || req.query.perPage || 50);
      const perPage = Math.min(100, Math.max(1, Number.isFinite(rawPerPage) ? rawPerPage : 50));
      const offset = (page - 1) * perPage;

      const { items: rawTasks, total } = await models.Task.query(filter, {
        sortSpec,
        offset,
        limit: perPage
      });

      const items = await hydrateTasks(models, rawTasks);
      res.status(200).json({
        items,
        page,
        perPage,
        total,
        totalPages: Math.max(1, Math.ceil(total / perPage))
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/projects/:id/tasks
  router.post('/:id/tasks', async (req, res, next) => {
    try {
      const models = getModels();
      const { project, isOwner } = await requireProjectMember(models, req.params.id, req.user.id);
      const input = validateTaskInput(req.body, { partial: false });

      if (input.status === 'done' && !isOwner) {
        throw createError(
          403,
          'OWNER_APPROVAL_REQUIRED',
          'Only the project owner can verify and mark tasks as Done. Place the task in Review for owner approval.'
        );
      }

      if (input.assigneeId !== null) {
        const assigneeMember = await models.ProjectMember.findOne(project.id, input.assigneeId);
        if (!assigneeMember || assigneeMember.status === 'pending') {
          throw createError(
            400,
            'VALIDATION_ERROR',
            'Assignee must be an approved member of this project'
          );
        }
      }

      const created = await models.Task.create({
        projectId: project.id,
        title: input.title,
        description: input.description,
        status: input.status || 'todo',
        priority: input.priority || 'medium',
        dueDate: input.dueDate,
        assigneeId: input.assigneeId,
        labels: input.labels || [],
        subtasks: input.subtasks || [],
        createdBy: req.user.id,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      const [serialized] = await hydrateTasks(models, [created]);
      const io = getIo?.();

      await logActivity(models, {
        projectId: project.id,
        userId: req.user.id,
        taskId: created.id,
        action: 'task_created',
        detail: `Created task "${created.title}" (${created.status})`,
        io
      });

      if (io) {
        io.to(`project:${project.id}`).emit('task:created', serialized);
      }

      res.status(201).json(serialized);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id/activities
  router.get('/:id/activities', async (req, res, next) => {
    try {
      const models = getModels();
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));

      const logs = await models.ActivityLog.findByProject(project.id, limit);
      const [actors, tasks] = await Promise.all([
        models.User.findByIds(logs.map((l) => l.userId)),
        models.Task.findByIds(logs.map((l) => l.taskId).filter(Boolean))
      ]);
      const actorMap = new Map(actors.map((u) => [u.id, u]));
      const taskMap = new Map(tasks.map((t) => [t.id, t]));

      res.status(200).json(
        logs.map((entry) => {
          const actor = actorMap.get(entry.userId);
          const task = entry.taskId ? taskMap.get(entry.taskId) : null;
          return {
            id: entry.id,
            projectId: entry.projectId,
            taskId: entry.taskId,
            taskTitle: task?.title || null,
            action: entry.action,
            detail: entry.detail,
            actor: actor
              ? { id: actor.id, name: actor.name, email: actor.email }
              : { id: entry.userId, name: 'Member', email: '' },
            createdAt: entry.createdAt
          };
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id/stats
  router.get('/:id/stats', async (req, res, next) => {
    try {
      const models = getModels();
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);

      const [memberships, tasks, activities] = await Promise.all([
        models.ProjectMember.findApprovedByProject(project.id),
        models.Task.findByProject(project.id),
        models.ActivityLog.findAllByProject(project.id)
      ]);

      const users = await models.User.findByIds(memberships.map((m) => m.userId));
      const userMap = new Map(users.map((u) => [u.id, u]));

      const taskIds = tasks.map((t) => t.id);
      const comments =
        taskIds.length > 0 ? await models.Comment.findByTaskIds(taskIds) : [];

      const memberStats = memberships.map((m) => {
        const uid = m.userId;
        const u = userMap.get(uid);
        const userTasks = tasks.filter((t) => t.assigneeId === uid);
        const todoTasks = userTasks.filter((t) => t.status === 'todo').length;
        const doingTasks = userTasks.filter((t) => t.status === 'doing').length;
        const reviewTasks = userTasks.filter((t) => t.status === 'review').length;
        const completedTasks = userTasks.filter((t) => t.status === 'done').length;
        const overdueTasks = userTasks.filter(
          (t) => computeDueAlert(t.dueDate, t.status) === 'overdue'
        ).length;
        const userComments = comments.filter((c) => c.userId === uid).length;
        const userActivities = activities.filter((a) => a.userId === uid).length;
        const assignedTasks = userTasks.length;
        const completionRate =
          assignedTasks > 0 ? Math.round((completedTasks / assignedTasks) * 100) : 0;

        return {
          userId: uid,
          name: u?.name || 'Unknown',
          email: u?.email || '',
          role: m.role,
          assignedTasks,
          todoTasks,
          doingTasks,
          reviewTasks,
          completedTasks,
          overdueTasks,
          commentCount: userComments,
          activityCount: userActivities,
          completionRate
        };
      });

      const summary = {
        projectId: project.id,
        projectName: project.name,
        totalMembers: memberships.length,
        totalTasks: tasks.length,
        unassignedTasks: tasks.filter((t) => !t.assigneeId).length,
        todoCount: tasks.filter((t) => t.status === 'todo').length,
        doingCount: tasks.filter((t) => t.status === 'doing').length,
        reviewCount: tasks.filter((t) => t.status === 'review').length,
        doneCount: tasks.filter((t) => t.status === 'done').length,
        overdueCount: tasks.filter((t) => computeDueAlert(t.dueDate, t.status) === 'overdue')
          .length,
        dueSoonCount: tasks.filter((t) => computeDueAlert(t.dueDate, t.status) === 'due_soon')
          .length,
        totalComments: comments.length,
        totalActivities: activities.length
      };

      if (String(req.query.format || '').toLowerCase() === 'csv') {
        const header = [
          'Member ID',
          'Name',
          'Email',
          'Role',
          'Assigned Tasks',
          'To Do',
          'Doing',
          'Review',
          'Completed (Done)',
          'Overdue Tasks',
          'Comments',
          'Activity Logs',
          'Completion Rate (%)'
        ];
        const escapeCsv = (val) => {
          const str = String(val ?? '');
          return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
        };
        const rowsCsv = memberStats.map((row) =>
          [
            row.userId,
            row.name,
            row.email,
            row.role,
            row.assignedTasks,
            row.todoTasks,
            row.doingTasks,
            row.reviewTasks,
            row.completedTasks,
            row.overdueTasks,
            row.commentCount,
            row.activityCount,
            row.completionRate
          ]
            .map(escapeCsv)
            .join(',')
        );
        const csvContent = [header.join(','), ...rowsCsv].join('\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="teamboard-stats-project-${project.id}.csv"`
        );
        return res.status(200).send(csvContent);
      }

      res.status(200).json({
        summary,
        members: memberStats
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/projects/:id/assistant
  router.post('/:id/assistant', async (req, res, next) => {
    try {
      const models = getModels();
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message || message.length > 1000) {
        throw createError(400, 'VALIDATION_ERROR', 'Message is required (1-1000 characters)');
      }
      const history = Array.isArray(req.body?.history) ? req.body.history : [];
      const result = await askProjectAssistant({
        models,
        project,
        message,
        history
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
