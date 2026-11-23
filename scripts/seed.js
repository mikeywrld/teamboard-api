import { createAppDatabase } from '../src/config/db.js';
import { initModels } from '../src/models/index.js';
import { ensureDemoSeed } from '../src/services/seedData.js';

const db = createAppDatabase();
const models = initModels(db);
const force = process.argv.includes('--reset');

try {
  await db.authenticate();
  await db.sync();
  const result = await ensureDemoSeed(models, { force });
  console.log(
    result.seeded
      ? `PASS: Seeded demo account (Hoang Long), projects, tasks, comments, and activity logs (${db.getDialect()})`
      : `INFO: Database already contains data (${db.getDialect()}). Pass --reset to re-seed.`
  );
} catch (err) {
  console.error(`FAIL: Seed error (${err.message})`);
  process.exitCode = 1;
} finally {
  await db.close();
}
