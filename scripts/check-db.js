import { connectMongoDatabase } from '../src/config/db.js';

let conn;
try {
  conn = await connectMongoDatabase();
  console.log(`PASS: MongoDB connection established (database: ${conn.db.databaseName})`);
} catch (err) {
  console.error(
    `FAIL: MongoDB connection check (${err.message}). Check MONGODB_URI, Atlas Database Access user/password, and Network Access (0.0.0.0/0).`
  );
  process.exitCode = 1;
} finally {
  if (conn?.client) await conn.client.close();
}
