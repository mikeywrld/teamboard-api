import { Router } from 'express';
import crypto from 'node:crypto';
import { Op } from 'sequelize';
import { createError } from '../middleware/errorHandler.js';
import { requireProjectMember } from '../middleware/auth.js';
import {
  validateProjectInput,
  validateTaskInput,
  VALID_STATUSES,
  VALID_PRIORITIES
} from '../middleware/validate.js';
import { logActivity, computeDueAlert } from '../services/activity.js';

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
    const existing = await models.Project.findOne({ where: { joinCode: code } });
    if (!existing) return code;
  }
  return `TB-${Date.now().toString(36).toUpperCase()}`;
}

export function serializeTask(taskInstance) {
  const plain = typeof taskInstance.toJSON === 'function' ? taskInstance.toJSON() : taskInstance;
  return {
    id: plain.id,
    projectId: plain.projectId,
    title: plain.title,
    description: plain.description,
    status: plain.status,
    priority: plain.priority,
    dueDate: plain.dueDate || null,
    dueAlert: computeDueAlert(plain.dueDate, plain.status),
    assigneeId: plain.assigneeId ?? null,
    assignee: plain.assignee
      ? { id: plain.assignee.id, name: plain.assignee.name, email: plain.assignee.email }
      : null,
    createdBy: plain.createdBy,
    creator: plain.creator
      ? { id: plain.creator.id, name: plain.creator.name, email: plain.creator.email }
      : null,
    commentCount: Array.isArray(plain.comments)
      ? plain.comments.length
      : Number(plain.commentCount || 0),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt
  };
}

export function createProjectsRouter({ models, authMiddleware, getIo }) {
  const router = Router();
  router.use(authMiddleware);

  // GET /api/v1/projects
  router.get('/', async (req, res, next) => {
    try {
      const memberships = await models.ProjectMember.findAll({
        where: { userId: req.user.id },
        include: [
          {
            model: models.Project,
            as: 'project',
            include: [{ model: models.User, as: 'owner', attributes: ['id', 'name', 'email'] }]
          }
        ],
        order: [['joinedAt', 'DESC']]
      });

      const items = await Promise.all(
        memberships
          .filter((m) => m.project)
          .map(async (m) => {
            const p = m.project;
            const [memberCount, taskCount, doneCount] = await Promise.all([
              models.ProjectMember.count({ where: { projectId: p.id } }),
              models.Task.count({ where: { projectId: p.id } }),
              models.Task.count({ where: { projectId: p.id, status: 'done' } })
            ]);
            return {
              id: p.id,
              name: p.name,
              description: p.description,
              joinCode: p.joinCode,
              ownerId: p.ownerId,
              owner: p.owner
                ? { id: p.owner.id, name: p.owner.name, email: p.owner.email }
                : null,
              role: m.role,
              joinedAt: m.joinedAt,
              memberCount,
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
      const { name, description } = validateProjectInput(req.body);
      const joinCode = await createUniqueJoinCode(models);
      const t = await models.sequelize.transaction();
      try {
        const project = await models.Project.create(
          {
            name,
            description,
            joinCode,
            ownerId: req.user.id,
            createdAt: new Date()
          },
          { transaction: t }
        );

        await models.ProjectMember.create(
          {
            projectId: project.id,
            userId: req.user.id,
            role: 'owner',
            joinedAt: new Date()
          },
          { transaction: t }
        );

        await logActivity(models, {
          projectId: project.id,
          userId: req.user.id,
          action: 'project_created',
          detail: `Created project "${project.name}"`,
          transaction: t
        });

        await t.commit();

        res.status(201).json({
          id: project.id,
          name: project.name,
          description: project.description,
          joinCode: project.joinCode,
          ownerId: project.ownerId,
          owner: { id: req.user.id, name: req.user.name, email: req.user.email },
          role: 'owner',
          memberCount: 1,
          taskCount: 0,
          doneCount: 0,
          createdAt: project.createdAt
        });
      } catch (innerErr) {
        await t.rollback();
        throw innerErr;
      }
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/projects/join
  router.post('/join', async (req, res, next) => {
    try {
      const rawCode = typeof req.body?.joinCode === 'string' ? req.body.joinCode.trim().toUpperCase() : '';
      if (!rawCode) {
        throw createError(400, 'VALIDATION_ERROR', 'joinCode is required');
      }

      const project = await models.Project.findOne({
        where: { joinCode: rawCode },
        include: [{ model: models.User, as: 'owner', attributes: ['id', 'name', 'email'] }]
      });
      if (!project) {
        throw createError(404, 'PROJECT_NOT_FOUND', 'No project found with that join code');
      }

      let membership = await models.ProjectMember.findOne({
        where: { projectId: project.id, userId: req.user.id }
      });

      if (!membership) {
        membership = await models.ProjectMember.create({
          projectId: project.id,
          userId: req.user.id,
          role: 'member',
          joinedAt: new Date()
        });

        await logActivity(models, {
          projectId: project.id,
          userId: req.user.id,
          action: 'member_joined',
          detail: `${req.user.name} joined the project`,
          io: getIo?.()
        });
      }

      const [memberCount, taskCount, doneCount] = await Promise.all([
        models.ProjectMember.count({ where: { projectId: project.id } }),
        models.Task.count({ where: { projectId: project.id } }),
        models.Task.count({ where: { projectId: project.id, status: 'done' } })
      ]);

      res.status(200).json({
        id: project.id,
        name: project.name,
        description: project.description,
        joinCode: project.joinCode,
        ownerId: project.ownerId,
        owner: project.owner
          ? { id: project.owner.id, name: project.owner.name, email: project.owner.email }
          : null,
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

  // GET /api/v1/projects/:id
  router.get('/:id', async (req, res, next) => {
    try {
      const { project, membership } = await requireProjectMember(models, req.params.id, req.user.id);
      const [owner, memberCount, taskCount, doneCount] = await Promise.all([
        models.User.findByPk(project.ownerId, { attributes: ['id', 'name', 'email'] }),
        models.ProjectMember.count({ where: { projectId: project.id } }),
        models.Task.count({ where: { projectId: project.id } }),
        models.Task.count({ where: { projectId: project.id, status: 'done' } })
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

  // DELETE /api/v1/projects/:id
  router.delete('/:id', async (req, res, next) => {
    try {
      const { project, membership } = await requireProjectMember(models, req.params.id, req.user.id);
      if (membership.role !== 'owner' && project.ownerId !== req.user.id) {
        throw createError(403, 'FORBIDDEN', 'Only the project owner can delete this project');
      }

      const t = await models.sequelize.transaction();
      try {
        const tasks = await models.Task.findAll({
          where: { projectId: project.id },
          attributes: ['id'],
          transaction: t
        });
        const taskIds = tasks.map((task) => task.id);

        if (taskIds.length > 0) {
          await models.Comment.destroy({ where: { taskId: taskIds }, transaction: t });
        }
        await models.ActivityLog.destroy({ where: { projectId: project.id }, transaction: t });
        await models.Task.destroy({ where: { projectId: project.id }, transaction: t });
        await models.ProjectMember.destroy({ where: { projectId: project.id }, transaction: t });
        await project.destroy({ transaction: t });

        await t.commit();
        res.status(204).send();
      } catch (innerErr) {
        await t.rollback();
        throw innerErr;
      }
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id/members
  router.get('/:id/members', async (req, res, next) => {
    try {
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);
      const members = await models.ProjectMember.findAll({
        where: { projectId: project.id },
        include: [{ model: models.User, as: 'user', attributes: ['id', 'name', 'email'] }],
        order: [
          ['role', 'ASC'],
          ['joinedAt', 'ASC']
        ]
      });

      res.status(200).json(
        members.map((m) => ({
          id: m.user?.id ?? m.userId,
          userId: m.userId,
          name: m.user?.name ?? 'Unknown',
          email: m.user?.email ?? '',
          role: m.role,
          joinedAt: m.joinedAt
        }))
      );
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id/tasks
  router.get('/:id/tasks', async (req, res, next) => {
    try {
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);

      const where = { projectId: project.id };

      if (req.query.status) {
        const status = String(req.query.status).toLowerCase();
        if (!VALID_STATUSES.includes(status)) {
          throw createError(400, 'VALIDATION_ERROR', `Invalid status filter: ${status}`);
        }
        where.status = status;
      }

      if (req.query.priority) {
        const priority = String(req.query.priority).toLowerCase();
        if (!VALID_PRIORITIES.includes(priority)) {
          throw createError(400, 'VALIDATION_ERROR', `Invalid priority filter: ${priority}`);
        }
        where.priority = priority;
      }

      if (req.query.assignee !== undefined && req.query.assignee !== '') {
        if (req.query.assignee === 'unassigned') {
          where.assigneeId = null;
        } else {
          const assigneeId = Number(req.query.assignee);
          if (!Number.isInteger(assigneeId) || assigneeId <= 0) {
            throw createError(400, 'VALIDATION_ERROR', 'Invalid assignee filter');
          }
          where.assigneeId = assigneeId;
        }
      }

      if (req.query.q && String(req.query.q).trim()) {
        const keyword = `%${String(req.query.q).trim()}%`;
        where[Op.or] = [
          { title: { [Op.like]: keyword } },
          { description: { [Op.like]: keyword } }
        ];
      }

      const sortParam = String(req.query.sort || '-created-at').toLowerCase();
      const sortMap = {
        'due-date': [['dueDate', 'ASC'], ['id', 'ASC']],
        '-due-date': [['dueDate', 'DESC'], ['id', 'DESC']],
        'created-at': [['createdAt', 'ASC'], ['id', 'ASC']],
        '-created-at': [['createdAt', 'DESC'], ['id', 'DESC']],
        'priority': [['priority', 'ASC'], ['id', 'DESC']],
        '-priority': [['priority', 'DESC'], ['id', 'DESC']],
        'title': [['title', 'ASC'], ['id', 'ASC']],
        '-title': [['title', 'DESC'], ['id', 'DESC']]
      };
      const order = sortMap[sortParam];
      if (!order) {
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

      const { rows, count } = await models.Task.findAndCountAll({
        where,
        include: [
          { model: models.User, as: 'assignee', attributes: ['id', 'name', 'email'] },
          { model: models.User, as: 'creator', attributes: ['id', 'name', 'email'] },
          { model: models.Comment, as: 'comments', attributes: ['id'] }
        ],
        distinct: true,
        order,
        limit: perPage,
        offset
      });

      const items = rows.map(serializeTask);
      res.status(200).json({
        items,
        page,
        perPage,
        total: count,
        totalPages: Math.max(1, Math.ceil(count / perPage))
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/projects/:id/tasks
  router.post('/:id/tasks', async (req, res, next) => {
    try {
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);
      const input = validateTaskInput(req.body, { partial: false });

      if (input.assigneeId !== null) {
        const assigneeMember = await models.ProjectMember.findOne({
          where: { projectId: project.id, userId: input.assigneeId }
        });
        if (!assigneeMember) {
          throw createError(
            400,
            'VALIDATION_ERROR',
            'Assignee must be a member of this project'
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
        createdBy: req.user.id,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      const fullTask = await models.Task.findByPk(created.id, {
        include: [
          { model: models.User, as: 'assignee', attributes: ['id', 'name', 'email'] },
          { model: models.User, as: 'creator', attributes: ['id', 'name', 'email'] },
          { model: models.Comment, as: 'comments', attributes: ['id'] }
        ]
      });

      const serialized = serializeTask(fullTask);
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
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));

      const logs = await models.ActivityLog.findAll({
        where: { projectId: project.id },
        include: [
          { model: models.User, as: 'actor', attributes: ['id', 'name', 'email'] },
          { model: models.Task, as: 'task', attributes: ['id', 'title', 'status'] }
        ],
        order: [['createdAt', 'DESC'], ['id', 'DESC']],
        limit
      });

      res.status(200).json(
        logs.map((entry) => ({
          id: entry.id,
          projectId: entry.projectId,
          taskId: entry.taskId,
          taskTitle: entry.task?.title || null,
          action: entry.action,
          detail: entry.detail,
          actor: entry.actor
            ? { id: entry.actor.id, name: entry.actor.name, email: entry.actor.email }
            : { id: entry.userId, name: 'Member', email: '' },
          createdAt: entry.createdAt
        }))
      );
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/projects/:id/stats
  router.get('/:id/stats', async (req, res, next) => {
    try {
      const { project } = await requireProjectMember(models, req.params.id, req.user.id);

      const [memberships, tasks, activities] = await Promise.all([
        models.ProjectMember.findAll({
          where: { projectId: project.id },
          include: [{ model: models.User, as: 'user', attributes: ['id', 'name', 'email'] }],
          order: [['joinedAt', 'ASC']]
        }),
        models.Task.findAll({
          where: { projectId: project.id }
        }),
        models.ActivityLog.findAll({
          where: { projectId: project.id }
        })
      ]);

      const taskIds = tasks.map((t) => t.id);
      const comments =
        taskIds.length > 0
          ? await models.Comment.findAll({ where: { taskId: taskIds } })
          : [];

      const memberStats = memberships.map((m) => {
        const uid = m.userId;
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
          name: m.user?.name || 'Unknown',
          email: m.user?.email || '',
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
        overdueCount: tasks.filter((t) => computeDueAlert(t.dueDate, t.status) === 'overdue').length,
        dueSoonCount: tasks.filter((t) => computeDueAlert(t.dueDate, t.status) === 'due_soon').length,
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

  return router;
}
