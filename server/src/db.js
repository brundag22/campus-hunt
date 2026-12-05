import { createPool } from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

let pool = null;
let dbConfigured = false;

function buildPool({ database } = {}) {
  return createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: database || undefined,
    connectionLimit: 10,
    acquireTimeout: 60000,
    timeout: 60000,
    charset: 'utf8mb4',
  });
}

export function getPool() {
  if (!pool) {
    pool = buildPool(); // connect without a database initially
  }
  return pool;
}

export function setPool(newPool) {
  if (pool) {
    try { pool.end(); } catch { /* ignore */ }
  }
  pool = newPool;
  dbConfigured = true;
}

const TARGET_DB = process.env.DB_NAME || 'campus_hunt';

/**
 * Ensure the target database exists before the app pool uses it.
 * The pool is created without a database so the very first connection
 * works even when `campus_hunt` has not been created yet.
 */
export async function ensureDatabase() {
  const admin = getPool();
  await admin.query(
    `CREATE DATABASE IF NOT EXISTS \`${TARGET_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  // Recreate the pool with the target database so all subsequent queries use it.
  const next = buildPool({ database: TARGET_DB });
  const prev = pool;
  pool = next;
  dbConfigured = true;
  try { await prev.end(); } catch { /* ignore */ }
  return pool;
}

export async function checkDbConnection() {
  const conn = await getPool().getConnection();
  try {
    await conn.query('SELECT 1 AS connected');
    return true;
  } finally {
    conn.release();
  }
}

export default getPool();
