import { createAppDatabase } from '../src/config/db.js';
import { initModels } from '../src/models/index.js';

const db = createAppDatabase();
initModels(db);

try {
  await db.authenticate();
  await db.sync();
  console.log(`PASS: Database schema migrated (${db.getDialect()})`);
} catch (err) {
  console.error(`FAIL: Migration error (${err.message})`);
  process.exitCode = 1;
} finally {
  await db.close();
}
