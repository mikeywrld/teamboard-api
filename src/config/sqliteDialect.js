import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

function normalizeParams(params) {
  if (!Array.isArray(params)) return params;
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value instanceof Date) return value.toISOString();
    return value;
  });
}

class NodeSqliteDatabase {
  constructor(filename, mode, callback) {
    if (typeof mode === 'function') {
      callback = mode;
    }
    this.filename = filename || ':memory:';
    try {
      this._ensureOpen();
      if (callback) setImmediate(() => callback(null));
    } catch (err) {
      if (callback) setImmediate(() => callback(err));
    }
  }

  _ensureOpen() {
    if (!this.db) {
      if (this.filename && this.filename !== ':memory:') {
        fs.mkdirSync(path.dirname(this.filename), { recursive: true });
      }
      this.db = new DatabaseSync(this.filename);
      this.db.exec('PRAGMA foreign_keys = ON;');
    }
    return this.db;
  }

  serialize(callback) {
    if (callback) callback();
  }

  run(sql, params, callback) {
    if (typeof params === 'function') {
      callback = params;
      params = [];
    }
    try {
      const db = this._ensureOpen();
      const stmt = db.prepare(sql);
      const cleanParams = normalizeParams(params);
      const result = Array.isArray(cleanParams)
        ? stmt.run(...cleanParams)
        : cleanParams && typeof cleanParams === 'object'
          ? stmt.run(cleanParams)
          : stmt.run();
      const context = {
        lastID: Number(result?.lastInsertRowid ?? 0),
        changes: Number(result?.changes ?? 0)
      };
      if (callback) setImmediate(() => callback.call(context, null));
    } catch (err) {
      if (callback) setImmediate(() => callback(err));
    }
  }

  all(sql, params, callback) {
    if (typeof params === 'function') {
      callback = params;
      params = [];
    }
    try {
      const db = this._ensureOpen();
      const stmt = db.prepare(sql);
      const cleanParams = normalizeParams(params);
      const rows = Array.isArray(cleanParams)
        ? stmt.all(...cleanParams)
        : cleanParams && typeof cleanParams === 'object'
          ? stmt.all(cleanParams)
          : stmt.all();
      if (callback) setImmediate(() => callback(null, rows));
    } catch (err) {
      if (callback) setImmediate(() => callback(err));
    }
  }

  get(sql, params, callback) {
    if (typeof params === 'function') {
      callback = params;
      params = [];
    }
    try {
      const db = this._ensureOpen();
      const stmt = db.prepare(sql);
      const cleanParams = normalizeParams(params);
      const row = Array.isArray(cleanParams)
        ? stmt.get(...cleanParams)
        : cleanParams && typeof cleanParams === 'object'
          ? stmt.get(cleanParams)
          : stmt.get();
      if (callback) setImmediate(() => callback(null, row));
    } catch (err) {
      if (callback) setImmediate(() => callback(err));
    }
  }

  close(callback) {
    try {
      // Keep `:memory:` connection alive while Sequelize pool reuses the handle;
      // close file-backed connections cleanly (and _ensureOpen reopens if reused).
      if (this.db && this.filename !== ':memory:') {
        this.db.close();
        this.db = null;
      }
      if (callback) setImmediate(() => callback(null));
    } catch (err) {
      if (callback) setImmediate(() => callback(err));
    }
  }
}

export const nodeSqliteDialectModule = {
  Database: NodeSqliteDatabase,
  OPEN_READONLY: 1,
  OPEN_READWRITE: 2,
  OPEN_CREATE: 4
};
