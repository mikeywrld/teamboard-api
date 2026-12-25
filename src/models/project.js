export function createProjectCollection(db, getNextId) {
  const collection = db.collection('projects');

  return {
    collection,
    async ensureIndexes() {
      await collection.createIndex({ id: 1 }, { unique: true });
      await collection.createIndex({ joinCode: 1 }, { unique: true });
      await collection.createIndex({ ownerId: 1 });
    },
    async findById(id) {
      return collection.findOne({ id: Number(id) });
    },
    async findByJoinCode(joinCode) {
      return collection.findOne({ joinCode: String(joinCode).toUpperCase() });
    },
    async findByIds(ids = []) {
      const numericIds = [...new Set(ids.map(Number))];
      if (numericIds.length === 0) return [];
      return collection.find({ id: { $in: numericIds } }).toArray();
    },
    async create({ name, description = null, joinCode, ownerId, createdAt = new Date() }) {
      const id = await getNextId('projects');
      const doc = {
        id,
        name,
        description,
        joinCode: String(joinCode).toUpperCase(),
        ownerId: Number(ownerId),
        createdAt
      };
      await collection.insertOne(doc);
      return doc;
    },
    async updateById(id, { name, description }) {
      return collection.findOneAndUpdate(
        { id: Number(id) },
        { $set: { name, description: description ?? null, updatedAt: new Date() } },
        { returnDocument: 'after' }
      );
    },
    async deleteById(id) {
      return collection.deleteOne({ id: Number(id) });
    },
    async deleteAll() {
      return collection.deleteMany({});
    }
  };
}
