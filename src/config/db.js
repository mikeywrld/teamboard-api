import { MongoClient } from 'mongodb';
import { createMemoryMongoDb } from './memoryMongo.js';

const PLACEHOLDER_URI = 'replace_with_your_mongodb_atlas_uri';

export function hasConfiguredMongoUri(uri = process.env.MONGODB_URI) {
  return Boolean(
    uri &&
      uri.trim() &&
      uri.trim() !== PLACEHOLDER_URI &&
      !uri.includes('<db_password>')
  );
}

/**
 * Connects strictly to a real MongoDB cluster/server (used by scripts/check-db.js and production).
 */
export async function connectMongoDatabase(
  uri = process.env.MONGODB_URI,
  dbName = process.env.MONGODB_DB || 'teamboard'
) {
  if (!hasConfiguredMongoUri(uri)) {
    throw new Error(
      'MONGODB_URI is required (set your MongoDB Atlas connection string in .env)'
    );
  }

  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 10000
  });
  await client.connect();
  const db = client.db(dbName);
  await db.command({ ping: 1 });
  return { client, db, dialect: 'mongodb' };
}

/**
 * Connects to MongoDB when MONGODB_URI is configured.
 * In local dev/tests before MONGODB_URI is configured (or when memory=true), falls back to in-memory collections.
 */
export async function connectAppDatabase({ memory = false } = {}) {
  if (process.env.NODE_ENV === 'production' && !memory) {
    return connectMongoDatabase();
  }

  if (!memory && hasConfiguredMongoUri()) {
    return connectMongoDatabase();
  }

  const db = createMemoryMongoDb();
  return {
    client: {
      async close() {}
    },
    db,
    dialect: 'mongodb-memory'
  };
}
