function matchesCondition(docVal, cond) {
  if (cond instanceof RegExp) {
    return cond.test(String(docVal ?? ''));
  }
  if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
    if ('$regex' in cond) {
      const re =
        cond.$regex instanceof RegExp
          ? cond.$regex
          : new RegExp(String(cond.$regex), cond.$options || '');
      return re.test(String(docVal ?? ''));
    }
    if ('$in' in cond) {
      return Array.isArray(cond.$in) && cond.$in.includes(docVal);
    }
    if ('$ne' in cond) {
      return docVal !== cond.$ne;
    }
  }
  return docVal === cond;
}

function matchesFilter(doc, filter = {}) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$and' && Array.isArray(cond)) {
      if (!cond.every((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (!matchesCondition(doc[key], cond)) return false;
  }
  return true;
}

function cloneDoc(doc) {
  if (!doc) return null;
  const copy = { ...doc };
  for (const [k, v] of Object.entries(copy)) {
    if (v instanceof Date) copy[k] = new Date(v.getTime());
  }
  return copy;
}

class MemoryCursor {
  constructor(items) {
    this._items = items;
  }

  sort(sortSpec = {}) {
    const entries = Object.entries(sortSpec);
    if (entries.length > 0) {
      this._items.sort((a, b) => {
        for (const [field, dir] of entries) {
          const av = a[field];
          const bv = b[field];
          if (av === bv) continue;
          if (av === null || av === undefined) return dir === 1 ? -1 : 1;
          if (bv === null || bv === undefined) return dir === 1 ? 1 : -1;
          const cmp = av < bv ? -1 : 1;
          return dir === -1 ? -cmp : cmp;
        }
        return 0;
      });
    }
    return this;
  }

  skip(n) {
    if (n > 0) {
      this._items = this._items.slice(n);
    }
    return this;
  }

  limit(n) {
    if (n >= 0) {
      this._items = this._items.slice(0, n);
    }
    return this;
  }

  async toArray() {
    return this._items.map(cloneDoc);
  }
}

class MemoryCollection {
  constructor(name) {
    this.collectionName = name;
    this._docs = [];
    this._autoOid = 1;
  }

  async createIndex() {
    return 'ok';
  }

  async findOne(filter = {}) {
    const found = this._docs.find((d) => matchesFilter(d, filter));
    return found ? cloneDoc(found) : null;
  }

  find(filter = {}) {
    const matched = this._docs.filter((d) => matchesFilter(d, filter));
    return new MemoryCursor(matched);
  }

  async countDocuments(filter = {}) {
    return this._docs.filter((d) => matchesFilter(d, filter)).length;
  }

  async insertOne(doc) {
    const record = cloneDoc(doc);
    if (record._id === undefined) {
      record._id = `mem_${this.collectionName}_${this._autoOid++}`;
    }
    this._docs.push(record);
    return { acknowledged: true, insertedId: record._id };
  }

  async insertMany(docs = []) {
    const insertedIds = {};
    docs.forEach((doc, idx) => {
      const record = cloneDoc(doc);
      if (record._id === undefined) {
        record._id = `mem_${this.collectionName}_${this._autoOid++}`;
      }
      this._docs.push(record);
      insertedIds[idx] = record._id;
    });
    return { acknowledged: true, insertedCount: docs.length, insertedIds };
  }

  async findOneAndUpdate(filter = {}, update = {}, options = {}) {
    let idx = this._docs.findIndex((d) => matchesFilter(d, filter));
    if (idx === -1) {
      if (!options.upsert) return null;
      const base = {};
      for (const [k, v] of Object.entries(filter)) {
        if (!k.startsWith('$') && (typeof v !== 'object' || v === null)) {
          base[k] = v;
        }
      }
      if (base._id === undefined) {
        base._id = `mem_${this.collectionName}_${this._autoOid++}`;
      }
      if (update.$setOnInsert) {
        Object.assign(base, cloneDoc(update.$setOnInsert));
      }
      this._docs.push(base);
      idx = this._docs.length - 1;
    }

    const before = cloneDoc(this._docs[idx]);
    const target = this._docs[idx];

    if (update.$set) {
      Object.assign(target, cloneDoc(update.$set));
    }
    if (update.$inc) {
      for (const [k, delta] of Object.entries(update.$inc)) {
        target[k] = Number(target[k] || 0) + Number(delta);
      }
    }

    const after = cloneDoc(target);
    return options.returnDocument === 'before' ? before : after;
  }

  async updateOne(filter = {}, update = {}) {
    const doc = this._docs.find((d) => matchesFilter(d, filter));
    if (!doc) return { matchedCount: 0, modifiedCount: 0 };
    if (update.$set) Object.assign(doc, cloneDoc(update.$set));
    if (update.$inc) {
      for (const [k, delta] of Object.entries(update.$inc)) {
        doc[k] = Number(doc[k] || 0) + Number(delta);
      }
    }
    return { matchedCount: 1, modifiedCount: 1 };
  }

  async updateMany(filter = {}, update = {}) {
    const matched = this._docs.filter((d) => matchesFilter(d, filter));
    for (const doc of matched) {
      if (update.$set) Object.assign(doc, cloneDoc(update.$set));
    }
    return { matchedCount: matched.length, modifiedCount: matched.length };
  }

  async deleteOne(filter = {}) {
    const idx = this._docs.findIndex((d) => matchesFilter(d, filter));
    if (idx === -1) return { deletedCount: 0 };
    this._docs.splice(idx, 1);
    return { deletedCount: 1 };
  }

  async deleteMany(filter = {}) {
    const beforeLen = this._docs.length;
    this._docs = this._docs.filter((d) => !matchesFilter(d, filter));
    return { deletedCount: beforeLen - this._docs.length };
  }
}

export function createMemoryMongoDb(dbName = 'teamboard_memory') {
  const collections = new Map();
  return {
    databaseName: dbName,
    isMemoryFallback: true,
    collection(name) {
      if (!collections.has(name)) {
        collections.set(name, new MemoryCollection(name));
      }
      return collections.get(name);
    },
    async command() {
      return { ok: 1 };
    }
  };
}
