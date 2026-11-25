export function createProjectMemberCollection(db) {
  const collection = db.collection('project_members');

  return {
    collection,
    async ensureIndexes() {
      await collection.createIndex({ projectId: 1, userId: 1 }, { unique: true });
      await collection.createIndex({ userId: 1 });
    },
    async findOne(projectId, userId) {
      return collection.findOne({
        projectId: Number(projectId),
        userId: Number(userId)
      });
    },
    async findByUser(userId) {
      return collection
        .find({ userId: Number(userId) })
        .sort({ joinedAt: -1 })
        .toArray();
    },
    async findByProject(projectId) {
      return collection
        .find({ projectId: Number(projectId) })
        .sort({ role: -1, joinedAt: 1 })
        .toArray();
    },
    async countByProject(projectId) {
      return collection.countDocuments({ projectId: Number(projectId) });
    },
    async create({ projectId, userId, role = 'member', joinedAt = new Date() }) {
      const doc = {
        projectId: Number(projectId),
        userId: Number(userId),
        role,
        joinedAt
      };
      await collection.insertOne(doc);
      return doc;
    },
    async bulkCreate(items = []) {
      if (items.length === 0) return [];
      const docs = items.map((item) => ({
        projectId: Number(item.projectId),
        userId: Number(item.userId),
        role: item.role || 'member',
        joinedAt: item.joinedAt || new Date()
      }));
      await collection.insertMany(docs);
      return docs;
    },
    async deleteByProject(projectId) {
      return collection.deleteMany({ projectId: Number(projectId) });
    },
    async deleteAll() {
      return collection.deleteMany({});
    }
  };
}
