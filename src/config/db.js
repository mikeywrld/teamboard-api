import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Sequelize } from 'sequelize';
import { nodeSqliteDialectModule } from './sqliteDialect.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Strict MySQL database instance used by scripts/check-db.js and production MySQL deployments.
 */
export function createDatabase() {
  for (const key of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!process.env[key] || process.env[key] === 'replace_with_your_local_password') {
      throw new Error(`${key} is required`);
    }
  }
  return new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASSWORD, {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    dialect: 'mysql',
    logging: false,
    dialectOptions: {
      connectTimeout: 10000,
      ...(process.env.DB_SSL === 'true' ? { ssl: { rejectUnauthorized: true } } : {})
    },
    pool: { max: 5, min: 0, acquire: 15000, idle: 10000 }
  });
}

/**
 * Creates a Sequelize instance for runtime:
 * - Uses MySQL when DB_DIALECT=mysql or when valid MySQL credentials are configured.
 * - Falls back to local SQLite (via Node's built-in node:sqlite) in development/test when MySQL is not configured.
 */
export function createAppDatabase({ storage } = {}) {
  const dialect = (process.env.DB_DIALECT || '').toLowerCase();
  const hasMysqlCreds =
    process.env.DB_HOST &&
    process.env.DB_NAME &&
    process.env.DB_USER &&
    process.env.DB_PASSWORD &&
    process.env.DB_PASSWORD !== 'replace_with_your_local_password';

  if (dialect === 'mysql' || (dialect !== 'sqlite' && hasMysqlCreds && !storage)) {
    return createDatabase();
  }

  const defaultStorage =
    process.env.DB_STORAGE ||
    path.resolve(__dirname, '../../data/teamboard.sqlite');

  return new Sequelize({
    dialect: 'sqlite',
    dialectModule: nodeSqliteDialectModule,
    storage: storage || defaultStorage,
    logging: false,
    pool: { max: 1, min: 1, idle: Infinity }
  });
}
