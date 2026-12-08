import bcrypt from 'bcryptjs';

export async function ensureDemoSeed(models, { force = false } = {}) {
  if (force) {
    await models.Comment.deleteAll();
    await models.ActivityLog.deleteAll();
    await models.Task.deleteAll();
    await models.ProjectMember.deleteAll();
    await models.Project.deleteAll();
    await models.User.deleteAll();
    await models.resetCounters();
  } else {
    const userCount = await models.User.count();
    if (userCount > 0) {
      return { seeded: false };
    }
  }

  const passwordHash = await bcrypt.hash('password123', 10);
  const now = new Date();

  const [hoangLong, minhKhoa, thuHa] = await Promise.all([
    models.User.create({
      name: 'Hoang Long',
      email: 'long@student.uit.edu.vn',
      passwordHash,
      createdAt: now
    }),
    models.User.create({
      name: 'Minh Khoa',
      email: 'khoa@teamboard.demo',
      passwordHash,
      createdAt: now
    }),
    models.User.create({
      name: 'Thu Ha',
      email: 'ha@teamboard.demo',
      passwordHash,
      createdAt: now
    })
  ]);

  const project1 = await models.Project.create({
    name: 'CampusFood — Mobile Ordering App',
    description:
      'Campus food pre-order & pickup platform helping students skip cafeteria lines between classes.',
    joinCode: 'TB-CAMPUS',
    ownerId: hoangLong.id,
    createdAt: now
  });

  const project2 = await models.Project.create({
    name: 'TechFest 2026 — Hackathon Event',
    description:
      'Annual university hackathon planning: sponsor outreach, speaker schedule, venue logistics, and registration portal.',
    joinCode: 'TB-FEST26',
    ownerId: hoangLong.id,
    createdAt: now
  });

  await models.ProjectMember.bulkCreate([
    { projectId: project1.id, userId: hoangLong.id, role: 'owner', joinedAt: now },
    { projectId: project1.id, userId: minhKhoa.id, role: 'member', joinedAt: now },
    { projectId: project1.id, userId: thuHa.id, role: 'member', joinedAt: now },
    { projectId: project2.id, userId: hoangLong.id, role: 'owner', joinedAt: now },
    { projectId: project2.id, userId: thuHa.id, role: 'member', joinedAt: now }
  ]);

  const formatDate = (offsetDays) => {
    const d = new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  };

  const t1 = await models.Task.create({
    projectId: project1.id,
    title: 'Design menu & cart wireframes',
    description: 'Create responsive mobile flows for browsing stalls, customizing toppings, and viewing cart summary.',
    status: 'done',
    priority: 'high',
    dueDate: formatDate(-3),
    assigneeId: thuHa.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t2 = await models.Task.create({
    projectId: project1.id,
    title: 'Build cafeteria vendor listing API',
    description: 'Expose paginated vendor and daily menu endpoints with category and availability filters.',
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
    title: 'Set up QR pickup confirmation flow',
    description: 'Generate unique pickup QR codes per order so canteen staff can scan and mark orders collected.',
    status: 'done',
    priority: 'medium',
    dueDate: formatDate(-1),
    assigneeId: minhKhoa.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  const t4 = await models.Task.create({
    projectId: project1.id,
    title: 'Integrate VNPay sandbox checkout',
    description: 'Verify payment callback signature and handle failed or cancelled transactions cleanly.',
    status: 'review',
    priority: 'high',
    dueDate: formatDate(1),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  await models.Task.create({
    projectId: project1.id,
    title: 'Add dietary & allergen filter tags',
    description: 'Allow students to filter vegetarian, spicy, and nut-free meals directly on the home screen.',
    status: 'doing',
    priority: 'medium',
    dueDate: formatDate(1),
    assigneeId: thuHa.id,
    createdBy: thuHa.id,
    createdAt: now,
    updatedAt: now
  });

  const t6 = await models.Task.create({
    projectId: project1.id,
    title: 'Fix peak-hour order queue timeout',
    description: 'Optimize kitchen queue polling at 11:30–12:15 lunch rush to prevent request timeouts.',
    status: 'doing',
    priority: 'high',
    dueDate: formatDate(-1),
    assigneeId: minhKhoa.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  await models.Task.create({
    projectId: project1.id,
    title: 'Add push alert when order is ready',
    description: 'Notify students when their meal moves from Preparing to Ready for Pickup.',
    status: 'todo',
    priority: 'medium',
    dueDate: formatDate(4),
    assigneeId: minhKhoa.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  await models.Task.create({
    projectId: project1.id,
    title: 'Run usability test with 15 students',
    description: 'Collect feedback on checkout speed and pickup instructions during lunch break.',
    status: 'todo',
    priority: 'low',
    dueDate: formatDate(6),
    assigneeId: thuHa.id,
    createdBy: thuHa.id,
    createdAt: now,
    updatedAt: now
  });

  // Project 2 starter tasks
  await models.Task.create({
    projectId: project2.id,
    title: 'Confirm auditorium & Wi-Fi capacity',
    description: 'Coordinate with facilities team for 200 participants and backup power strips.',
    status: 'done',
    priority: 'high',
    dueDate: formatDate(-2),
    assigneeId: hoangLong.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  await models.Task.create({
    projectId: project2.id,
    title: 'Publish sponsor & prize tier deck',
    description: 'Send sponsorship packages to 5 local tech companies and confirm judge panel.',
    status: 'doing',
    priority: 'high',
    dueDate: formatDate(1),
    assigneeId: thuHa.id,
    createdBy: hoangLong.id,
    createdAt: now,
    updatedAt: now
  });

  await models.Task.create({
    projectId: project2.id,
    title: 'Open team registration landing page',
    description: 'Launch signup form with team size validation (2–4 members) and automated confirmation.',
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
      userId: thuHa.id,
      content: 'Uploaded mobile checkout wireframes and shared component spacing tokens.',
      createdAt: now
    },
    {
      taskId: t2.id,
      userId: hoangLong.id,
      content: 'Vendor & menu endpoints are live and tested with 12 sample campus stalls.',
      createdAt: now
    },
    {
      taskId: t4.id,
      userId: minhKhoa.id,
      content: 'Tested sandbox refund & timeout callbacks — looks ready to merge!',
      createdAt: now
    },
    {
      taskId: t6.id,
      userId: hoangLong.id,
      content: 'Prioritizing this before lunch testing tomorrow so orders never stall.',
      createdAt: now
    }
  ]);

  await models.ActivityLog.bulkCreate([
    {
      projectId: project1.id,
      userId: hoangLong.id,
      taskId: null,
      action: 'project_created',
      detail: 'Created project "CampusFood — Mobile Ordering App"',
      createdAt: now
    },
    {
      projectId: project1.id,
      userId: minhKhoa.id,
      taskId: null,
      action: 'member_joined',
      detail: 'Minh Khoa joined the project',
      createdAt: now
    },
    {
      projectId: project1.id,
      userId: thuHa.id,
      taskId: null,
      action: 'member_joined',
      detail: 'Thu Ha joined the project',
      createdAt: now
    },
    {
      projectId: project1.id,
      userId: thuHa.id,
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
      userId: minhKhoa.id,
      taskId: t3.id,
      action: 'task_moved',
      detail: 'review -> done',
      createdAt: now
    }
  ]);

  return { seeded: true };
}
