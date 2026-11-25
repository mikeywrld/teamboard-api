export function createCommentCollection(db, getNextId) {
  const collection = db.collection('comments');

  return {
    collection,
    async ensureIndexes() {
      await collection.createIndex({ id: 1 }, { unique: true });
      await collection.createIndex({ taskId: 1, createdAt: 1 });
    },
    async findByTask(taskId) {
      return collection
        .find({ taskId: Number(taskId) })
        .sort({ createdAt: 1, id: 1 })
        .toArray();
    },
    async findByTaskIds(taskIds = []) {
      const numericIds = [...new Set(taskIds.map(Number))];
      if (numericIds.length === 0) return [];
      return collection
        .find({ taskId: { $in: numericIds } })
        .sort({ createdAt: 1, id: 1 })
        .toArray();
    },
    async create({ taskId, userId, content, createdAt = new Date() }) {
      const id = await getNextId('comments');
      const doc = {
        id,
        taskId: Number(taskId),
        userId: Number(userId),
        content,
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
    async deleteByTask(taskId) {
      return collection.deleteMany({ taskId: Number(taskId) });
    },
    async deleteByTaskIds(taskIds = []) {
      const numericIds = taskIds.map(Number);
      if (numericIds.length === 0) return { deletedCount: 0 };
      return collection.deleteMany({ taskId: { $in: numericIds } });
    },
    async deleteAll() {
      return collection.deleteMany({});
    }
  };
}
