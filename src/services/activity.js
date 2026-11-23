export async function logActivity(
  models,
  { projectId, userId, taskId = null, action, detail = null, transaction = undefined, io = null }
) {
  const entry = await models.ActivityLog.create(
    {
      projectId,
      userId,
      taskId,
      action,
      detail,
      createdAt: new Date()
    },
    transaction ? { transaction } : undefined
  );

  if (io) {
    io.to(`project:${projectId}`).emit('activity:created', {
      id: entry.id,
      projectId,
      userId,
      taskId,
      action,
      detail,
      createdAt: entry.createdAt
    });
  }

  return entry;
}

/**
 * Computes deadline warning state (F10):
 * - 'completed' if status === 'done'
 * - 'none' if no dueDate
 * - 'overdue' if dueDate is in the past
 * - 'due_soon' if due within 48 hours
 * - 'normal' otherwise
 */
export function computeDueAlert(dueDate, status, now = new Date()) {
  if (status === 'done') return 'completed';
  if (!dueDate) return 'none';

  // End of due date in UTC/local comparison (23:59:59)
  const dueEnd = new Date(`${dueDate}T23:59:59`);
  const diffMs = dueEnd.getTime() - now.getTime();
  const hoursRemaining = diffMs / (1000 * 60 * 60);

  if (diffMs < 0) return 'overdue';
  if (hoursRemaining <= 48) return 'due_soon';
  return 'normal';
}
