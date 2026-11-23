import bcrypt from 'bcryptjs';

export async function ensureDemoSeed(models, { force = false } = {}) {
  if (force) {
    await models.Comment.destroy({ where: {} });
    await models.ActivityLog.destroy({ where: {} });
    await models.Task.destroy({ where: {} });
    await models.ProjectMember.destroy({ where: {} });
    await models.Project.destroy({ where: {} });
    await models.User.destroy({ where: {} });
  } else {
    const userCount = await models.User.count();
    if (userCount > 0) {
      return { seeded: false };
    }
  }

  const passwordHash = await bcrypt.hash('password123', 10);
  const now = new Date();

  const hoangLong = await models.User.create({
    name: 'Hoang Long',
    email: 'long@student.uit.edu.vn',
    passwordHash,
    createdAt: now
  });

  const project1 = await models.Project.create({
    name: 'TeamBoard – MSIS207 Final Project',
    description:
      'A Kanban-based Project Management Web App with automated contribution logs, deadline alerts, and realtime updates.',
    joinCode: 'TB-MSIS207',
    ownerId: hoangLong.id,
    createdAt: now
  });

  const project2 = await models.Project.create({
    name: 'Course Report & Slide Deck (Week 05)',
    description: 'Prepare English PowerPoint slides, short Word report, and 5-minute live demo rehearsal.',
    joinCode: 'TB-DEMO05',
    ownerId: hoangLong.id,
    createdAt: now
  });

  await models.ProjectMember.bulkCreate([
    { projectId: project1.id, userId: hoangLong.id, role: 'owner', joinedAt: now },
    { projectId: project2.id, userId: hoangLong.id, role: 'owner', joinedAt: now }
  ]);

  // Relative dates around current date for realistic overdue & due-soon alerts (F10)
  const formatDate = (offsetDays) => {
    const d = new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  };

  const t1 = await models.Task.create({
    projectId: project1.id,
    title: 'Design MySQL ERD & RESTful API v1 Contract',
    description: 'Define 6 tables (users, projects, project_members, tasks, comments, activity_logs) and 20 REST endpoints.',
    status: 'done',
    priority: 'high',
    dueDate: formatDate(-3),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t2 = await models.Task.create({
    projectId: project1.id,
    title: 'Build Figma Wireframes & CSS Design Tokens',
    description: 'Create 5 responsive screens (Login, Projects, Kanban Board, Task Modal, Contribution Stats) and semantic HTML5 structure.',
    status: 'done',
    priority: 'high',
    dueDate: formatDate(-2),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t3 = await models.Task.create({
    projectId: project1.id,
    title: 'Implement JWT Auth & Join Code Flow',
    description: 'Hash passwords with bcryptjs, issue stateless JWT tokens, and enforce project membership middleware.',
    status: 'done',
    priority: 'high',
    dueDate: formatDate(-1),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t4 = await models.Task.create({
    projectId: project1.id,
    title: 'Verify Realtime Socket.IO Sync Across Tabs',
    description: 'Ensure dragging or moving a task broadcasts task:moved to connected project sessions immediately.',
    status: 'review',
    priority: 'high',
    dueDate: formatDate(1),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t5 = await models.Task.create({
    projectId: project1.id,
    title: 'Polish Mobile 360px Responsive Kanban Layout',
    description: 'Test horizontal column scroll and quick status transition buttons on 360px mobile viewport.',
    status: 'doing',
    priority: 'medium',
    dueDate: formatDate(1),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t6 = await models.Task.create({
    projectId: project1.id,
    title: 'Finalize Cloud MySQL Migration & Seed Script',
    description: 'Verify schema.sql and seed.js on cloud MySQL before final presentation.',
    status: 'todo',
    priority: 'high',
    dueDate: formatDate(-1),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t7 = await models.Task.create({
    projectId: project1.id,
    title: 'Export Contribution CSV & Rehearse 5-Min Demo',
    description: 'Download CSV contribution report from Stats page and practice Q&A on REST constraints and CORS.',
    status: 'todo',
    priority: 'medium',
    dueDate: formatDate(5),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  await models.Comment.bulkCreate([
    {
      taskId: t1.id,
      userId: hoangLong.id,
      content: 'Completed all 6 Sequelize models and verified foreign key indexes.',
      createdAt: now
    },
    {
      taskId: t2.id,
      userId: hoangLong.id,
      content: 'Design tokens for status badges (todo, doing, review, done) are now in tokens.css.',
      createdAt: now
    },
    {
      taskId: t4.id,
      userId: hoangLong.id,
      content: 'Tested moving cards between Doing and Review — Socket.IO room broadcast works great!',
      createdAt: now
    },
    {
      taskId: t6.id,
      userId: hoangLong.id,
      content: 'Marked overdue to demonstrate the F10 deadline alert badge during the presentation.',
      createdAt: now
    }
  ]);

  await models.ActivityLog.bulkCreate([
    {
      projectId: project1.id,
      userId: hoangLong.id,
      taskId: null,
      action: 'project_created',
      detail: 'Created project "TeamBoard – MSIS207 Final Project"',
      createdAt: now
    },
    {
      projectId: project1.id,
      userId: hoangLong.id,
      taskId: t1.id,
      action: 'task_moved',
      detail: 'review -> done',
      createdAt: now
    },
    {
      projectId: project1.id,
      userId: hoangLong.id,
      taskId: t2.id,
      action: 'task_moved',
      detail: 'review -> done',
      createdAt: now
    },
    {
      projectId: project1.id,
      userId: hoangLong.id,
      taskId: t3.id,
      action: 'task_moved',
      detail: 'review -> done',
      createdAt: now
    },
    {
      projectId: project1.id,
      userId: hoangLong.id,
      taskId: t4.id,
      action: 'comment_added',
      detail: 'Commented on "Verify Realtime Socket.IO Sync Across Tabs"',
      createdAt: now
    }
  ]);

  return { seeded: true };
}
