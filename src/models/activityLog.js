export function createActivityLogCollection(db, getNextId) {
  const collection = db.collection('activity_logs');

  return {
    collection,
    async ensureIndexes() {
      await collection.createIndex({ id: 1 }, { unique: true });
      await collection.createIndex({ projectId: 1, createdAt: -1 });
    },
    async findByProject(projectId, limit = 50) {
      return collection
        .find({ projectId: Number(projectId) })
        .sort({ createdAt: -1, id: -1 })
        .limit(limit)
        .toArray();
    },
    async findAllByProject(projectId) {
      return collection.find({ projectId: Number(projectId) }).toArray();
    },
    async create({ projectId, userId, taskId = null, action, detail = null, createdAt = new Date() }) {
      const id = await getNextId('activity_logs');
      const doc = {
        id,
        projectId: Number(projectId),
        userId: Number(userId),
        taskId: taskId !== null && taskId !== undefined ? Number(taskId) : null,
        action,
        detail,
        createdAt
      };
      await collection.insertOne(doc);
      return doc;
    },
    async bulkCreate(items = []) {
      const results = [];
      for (const item of items) {
        results.push(await this.create(item));
      }
      return results;
    },
    async clearTaskRef(taskId) {
      return collection.updateMany(
        { taskId: Number(taskId) },
        { $set: { taskId: null } }
      );
    },
    async deleteByProject(projectId) {
      return collection.deleteMany({ projectId: Number(projectId) });
    },
    async deleteAll() {
      return collection.deleteMany({});
    }
  };
}
