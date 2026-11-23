import { defineUser } from './user.js';
import { defineProject } from './project.js';
import { defineProjectMember } from './projectMember.js';
import { defineTask } from './task.js';
import { defineComment } from './comment.js';
import { defineActivityLog } from './activityLog.js';

export function initModels(sequelize) {
  const User = defineUser(sequelize);
  const Project = defineProject(sequelize);
  const ProjectMember = defineProjectMember(sequelize);
  const Task = defineTask(sequelize);
  const Comment = defineComment(sequelize);
  const ActivityLog = defineActivityLog(sequelize);

  // Project ownership & membership
  User.hasMany(Project, { foreignKey: 'ownerId', as: 'ownedProjects' });
  Project.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

  User.hasMany(ProjectMember, { foreignKey: 'userId', as: 'memberships' });
  ProjectMember.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  Project.hasMany(ProjectMember, { foreignKey: 'projectId', as: 'members' });
  ProjectMember.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

  // Tasks
  Project.hasMany(Task, { foreignKey: 'projectId', as: 'tasks' });
  Task.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

  User.hasMany(Task, { foreignKey: 'assigneeId', as: 'assignedTasks' });
  Task.belongsTo(User, { foreignKey: 'assigneeId', as: 'assignee' });

  User.hasMany(Task, { foreignKey: 'createdBy', as: 'createdTasks' });
  Task.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' });

  // Comments
  Task.hasMany(Comment, { foreignKey: 'taskId', as: 'comments' });
  Comment.belongsTo(Task, { foreignKey: 'taskId', as: 'task' });

  User.hasMany(Comment, { foreignKey: 'userId', as: 'comments' });
  Comment.belongsTo(User, { foreignKey: 'userId', as: 'author' });

  // Activity Logs
  Project.hasMany(ActivityLog, { foreignKey: 'projectId', as: 'activities' });
  ActivityLog.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

  User.hasMany(ActivityLog, { foreignKey: 'userId', as: 'activities' });
  ActivityLog.belongsTo(User, { foreignKey: 'userId', as: 'actor' });

  Task.hasMany(ActivityLog, { foreignKey: 'taskId', as: 'activities', constraints: false });
  ActivityLog.belongsTo(Task, { foreignKey: 'taskId', as: 'task', constraints: false });

  return {
    sequelize,
    User,
    Project,
    ProjectMember,
    Task,
    Comment,
    ActivityLog
  };
}
