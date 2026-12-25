export function createAttachmentCollection(db, getNextId) {
  const collection = db.collection('attachments');

  return {
    collection,
    async ensureIndexes() {
      await collection.createIndex({ id: 1 }, { unique: true });
      await collection.createIndex({ taskId: 1, createdAt: 1 });
      await collection.createIndex({ projectId: 1 });
    },
    async findById(id) {
      return collection.findOne({ id: Number(id) });
    },
    async findByTask(taskId) {
      return collection
        .find({ taskId: Number(taskId) })
        .sort({ createdAt: 1, id: 1 })
        .toArray();
    },
    async countByTaskIds(taskIds = []) {
      const numericIds = [...new Set(taskIds.filter(Boolean).map(Number))];
      if (numericIds.length === 0) return new Map();
      const rows = await collection
        .find({ taskId: { $in: numericIds } }, { projection: { taskId: 1 } })
        .toArray();
      const counts = new Map();
      for (const r of rows) {
        const tid = Number(r.taskId);
        counts.set(tid, (counts.get(tid) || 0) + 1);
      }
      return counts;
    },
    async create({
      taskId,
      projectId,
      uploaderId,
      filename,
      mimeType,
      size,
      dataUrl,
      createdAt = new Date()
    }) {
      const id = await getNextId('attachments');
      const doc = {
        id,
        taskId: Number(taskId),
        projectId: Number(projectId),
        uploaderId: Number(uploaderId),
        filename,
        mimeType,
        size: Number(size || 0),
        dataUrl,
        createdAt
      };
      await collection.insertOne(doc);
      return doc;
    },
    async deleteById(id) {
      return collection.deleteOne({ id: Number(id) });
    },
    async deleteByTask(taskId) {
      return collection.deleteMany({ taskId: Number(taskId) });
    },
    async deleteByTaskIds(taskIds = []) {
      const numericIds = [...new Set(taskIds.filter(Boolean).map(Number))];
      if (numericIds.length === 0) return { deletedCount: 0 };
      return collection.deleteMany({ taskId: { $in: numericIds } });
    },
    async deleteByProject(projectId) {
      return collection.deleteMany({ projectId: Number(projectId) });
    },
    async deleteAll() {
      return collection.deleteMany({});
    }
  };
}
