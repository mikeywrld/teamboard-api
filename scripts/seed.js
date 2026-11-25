import { connectMongoDatabase } from '../src/config/db.js';
import { initModels } from '../src/models/index.js';
import { ensureDemoSeed } from '../src/services/seedData.js';

const force = process.argv.includes('--reset');
let conn;

try {
  conn = await connectMongoDatabase();
  const models = initModels(conn.db);
  await models.ensureIndexes();
  const result = await ensureDemoSeed(models, { force });
  console.log(
    result.seeded
      ? `PASS: Seeded demo account (Hoang Long), projects, tasks, comments, and activity logs into MongoDB (${conn.db.databaseName})`
      : `INFO: MongoDB (${conn.db.databaseName}) already contains data. Pass --reset to re-seed.`
  );
} catch (err) {
  console.error(`FAIL: MongoDB seed error (${err.message})`);
  process.exitCode = 1;
} finally {
  if (conn?.client) await conn.client.close();
}
