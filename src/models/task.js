export function createTaskCollection(db, getNextId) {
  const collection = db.collection('tasks');

  return {
    collection,
    async ensureIndexes() {
      await collection.createIndex({ id: 1 }, { unique: true });
      await collection.createIndex({ projectId: 1, status: 1 });
      await collection.createIndex({ projectId: 1, assigneeId: 1 });
    },
    async findById(id) {
      return collection.findOne({ id: Number(id) });
    },
    async findByIds(ids = []) {
      const numericIds = [...new Set(ids.filter(Boolean).map(Number))];
      if (numericIds.length === 0) return [];
      return collection.find({ id: { $in: numericIds } }).toArray();
    },
    async findByProject(projectId) {
      return collection.find({ projectId: Number(projectId) }).toArray();
    },
    async query(filter = {}, { sortSpec = { createdAt: -1, id: -1 }, offset = 0, limit = 50 } = {}) {
      const [items, total] = await Promise.all([
        collection.find(filter).sort(sortSpec).skip(offset).limit(limit).toArray(),
        collection.countDocuments(filter)
      ]);
      return { items, total };
    },
    async count(filter = {}) {
      return collection.countDocuments(filter);
    },
    async create({
      projectId,
      title,
      description = null,
      status = 'todo',
      priority = 'medium',
      dueDate = null,
      assigneeId = null,
      labels = [],
      subtasks = [],
      createdBy,
      createdAt = new Date(),
      updatedAt = new Date()
    }) {
      const id = await getNextId('tasks');
      const doc = {
        id,
        projectId: Number(projectId),
        title,
        description,
        status,
        priority,
        dueDate: dueDate || null,
        assigneeId: assigneeId !== null && assigneeId !== undefined ? Number(assigneeId) : null,
        labels: Array.isArray(labels) ? labels : [],
        subtasks: Array.isArray(subtasks) ? subtasks : [],
        createdBy: Number(createdBy),
        createdAt,
        updatedAt
      };
      await collection.insertOne(doc);
      return doc;
    },
    async updateById(id, updates) {
      return collection.findOneAndUpdate(
        { id: Number(id) },
        { $set: { ...updates, updatedAt: new Date() } },
        { returnDocument: 'after' }
      );
    },
    async deleteById(id) {
      return collection.deleteOne({ id: Number(id) });
    },
    async deleteByProject(projectId) {
      return collection.deleteMany({ projectId: Number(projectId) });
    },
    async deleteAll() {
      return collection.deleteMany({});
    }
  };
}
