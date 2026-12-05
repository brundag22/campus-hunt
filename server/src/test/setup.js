import { createPool } from 'mysql2/promise';
import fs from 'fs';
import path from 'path';

// Test database setup: use a separate test database so real data is never touched.
const TEST_DB = 'campus_hunt_test';

const POOL_CONFIG = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  connectTimeout: 15000, // fail fast if MySQL is unreachable
  connectionLimit: 5,
};

const adminPool = createPool({ ...POOL_CONFIG, database: 'mysql' });

let testPool;

export async function setupTestDatabase() {
  // Create test database if not exists.
  await adminPool.query(`CREATE DATABASE IF NOT EXISTS \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);

  testPool = createPool({ ...POOL_CONFIG, database: TEST_DB });

  // Run schema.sql against the test database.
  // The pool is already connected to TEST_DB, so we skip CREATE DATABASE / USE.
  const schemaPath = path.resolve(process.cwd(), 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  // Strip single-line SQL comments (-- ...) so statements don't start with '--'.
  const sqlWithoutComments = sql
    .split('\n')
    .map((line) => {
      const commentIdx = line.indexOf('--');
      if (commentIdx === -1) return line;
      // Don't strip '--' inside a string (rare in DDL); simple approach is fine here.
      return line.slice(0, commentIdx);
    })
    .join('\n');
  const conn = await testPool.getConnection();
  try {
    const statements = sqlWithoutComments
      .split(';')
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length > 0 &&
          !s.startsWith('CREATE DATABASE') &&
          !s.startsWith('USE '),
      );
    // eslint-disable-next-line no-console
    console.log(`[setup] Executing ${statements.length} schema statements against \`${TEST_DB}\``);
    for (const stmt of statements) {
      try {
        await conn.query(stmt);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(`[setup] FAILED: ${stmt.substring(0, 80)} -> ${e.message}`);
        throw e;
      }
    }
    const [tables] = await conn.query('SHOW TABLES');
    // eslint-disable-next-line no-console
    console.log(`[setup] Tables in \`${TEST_DB}\`:`, tables.map((t) => Object.values(t)[0]).join(', '));
  } finally {
    conn.release();
  }

  return testPool;
}

export async function teardownTestDatabase() {
  if (testPool) {
    try { await testPool.end(); } catch { /* ignore */ }
    testPool = null;
  }
  try {
    await adminPool.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  } catch {
    // ignore
  }
  try { await adminPool.end(); } catch { /* ignore */ }
}

export function getTestPool() {
  if (!testPool) throw new Error('Test database not initialized. Call setupTestDatabase first.');
  return testPool;
}

// Monkey-patch the app's db pool to use the test database for tests.
export function injectTestPool(moduleToPatch) {
  return testPool;
}
