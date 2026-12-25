import { createUserCollection } from './user.js';
import { createProjectCollection } from './project.js';
import { createProjectMemberCollection } from './projectMember.js';
import { createTaskCollection } from './task.js';
import { createCommentCollection } from './comment.js';
import { createAttachmentCollection } from './attachment.js';
import { createActivityLogCollection } from './activityLog.js';

export function initModels(db) {
  const counters = db.collection('counters');

  async function getNextId(sequenceName) {
    const updated = await counters.findOneAndUpdate(
      { _id: sequenceName },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' }
    );
    // MongoDB Node driver v6 returns the document directly (or .value in older versions)
    const doc = updated?.value ?? updated;
    return Number(doc.seq);
  }

  const User = createUserCollection(db, getNextId);
  const Project = createProjectCollection(db, getNextId);
  const ProjectMember = createProjectMemberCollection(db);
  const Task = createTaskCollection(db, getNextId);
  const Comment = createCommentCollection(db, getNextId);
  const Attachment = createAttachmentCollection(db, getNextId);
  const ActivityLog = createActivityLogCollection(db, getNextId);

  async function ensureIndexes() {
    await Promise.all([
      User.ensureIndexes(),
      Project.ensureIndexes(),
      ProjectMember.ensureIndexes(),
      Task.ensureIndexes(),
      Comment.ensureIndexes(),
      Attachment.ensureIndexes(),
      ActivityLog.ensureIndexes()
    ]);
  }

  async function resetCounters() {
    await counters.deleteMany({});
  }

  return {
    db,
    User,
    Project,
    ProjectMember,
    Task,
    Comment,
    Attachment,
    ActivityLog,
    ensureIndexes,
    resetCounters
  };
}
