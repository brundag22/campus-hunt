import fs from 'fs';
import path from 'path';
import { getPool } from './db.js';

const SCHEMA_PATH = path.resolve(process.cwd(), 'schema.sql');
const TARGET_DB = process.env.DB_NAME || 'campus_hunt';

/**
 * Reads schema.sql and executes each statement against MySQL.
 * idempotent: uses CREATE TABLE IF NOT EXISTS / CREATE DATABASE IF NOT EXISTS.
 * The database name is adapted from DB_NAME env so tests can target a test DB.
 */
export async function initializeSchema() {
  if (!fs.existsSync(SCHEMA_PATH)) {
    throw new Error(`Schema file not found at ${SCHEMA_PATH}`);
  }

  let sql = fs.readFileSync(SCHEMA_PATH, 'utf8');

  // Strip single-line SQL comments so statements don't start with '--'.
  sql = sql
    .split('\n')
    .map((line) => {
      const commentIdx = line.indexOf('--');
      if (commentIdx === -1) return line;
      return line.slice(0, commentIdx);
    })
    .join('\n');

  // The pool is already connected to the target database (ensureDatabase ran first),
  // so skip CREATE DATABASE / USE statements.
  const statements = sql
    .split(';')
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length > 0 &&
        !s.startsWith('CREATE DATABASE') &&
        !s.startsWith('USE '),
    );

  const conn = await getPool().getConnection();
  try {
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    // eslint-disable-next-line no-console
    console.log(`[schema] MySQL schema initialized for database \`${TARGET_DB}\`.`);
  } finally {
    conn.release();
  }
}

export default initializeSchema;
