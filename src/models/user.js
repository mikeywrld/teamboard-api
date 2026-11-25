export function createUserCollection(db, getNextId) {
  const collection = db.collection('users');

  return {
    collection,
    async ensureIndexes() {
      await collection.createIndex({ id: 1 }, { unique: true });
      await collection.createIndex({ email: 1 }, { unique: true });
    },
    async findById(id) {
      return collection.findOne({ id: Number(id) });
    },
    async findByEmail(email) {
      return collection.findOne({ email: String(email).toLowerCase() });
    },
    async findByIds(ids = []) {
      const numericIds = [...new Set(ids.filter((v) => v !== null && v !== undefined).map(Number))];
      if (numericIds.length === 0) return [];
      return collection.find({ id: { $in: numericIds } }).toArray();
    },
    async count() {
      return collection.countDocuments({});
    },
    async create({ name, email, passwordHash, createdAt = new Date() }) {
      const id = await getNextId('users');
      const doc = {
        id,
        name,
        email: String(email).toLowerCase(),
        passwordHash,
        createdAt
      };
      await collection.insertOne(doc);
      return doc;
    },
    async deleteAll() {
      return collection.deleteMany({});
    }
  };
}
