import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { closeDatabasePool, pool } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { runMigrations } from '../../src/db/migrator.js';

function assertTestDatabase(): void {
  if (env.NODE_ENV !== 'test' || env.DB_NAME === 'linkforge_db') {
    throw new Error(
      `Refusing to run destructive test database operation on "${env.DB_NAME}" (NODE_ENV=${env.NODE_ENV})`
    );
  }
}

/**
 * Ensures the dedicated test database exists, initializes tables from init.sql,
 * and runs versioned migrations cleanly without touching linkforge_db.
 */
export async function ensureTestDatabaseSchema(): Promise<void> {
  assertTestDatabase();

  const initSqlPath = path.resolve(
    import.meta.dirname,
    '..',
    '..',
    '..',
    'database',
    'init.sql'
  );

  const rawSql = fs.readFileSync(initSqlPath, 'utf8');
  const testDbSql = rawSql.replace(/linkforge_db/g, env.DB_NAME);

  const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    multipleStatements: true,
  });

  try {
    await connection.query(testDbSql);
  } finally {
    await connection.end();
  }

  await runMigrations({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
  });
}

/**
 * Truncates all application tables in the test database so every test starts cleanly.
 */
export async function resetTestDatabase(): Promise<void> {
  assertTestDatabase();

  const connection = await pool.getConnection();
  try {
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    await connection.query('TRUNCATE TABLE clicks');
    await connection.query('TRUNCATE TABLE links');
    await connection.query('TRUNCATE TABLE campaigns');
    await connection.query('TRUNCATE TABLE workspace_invitations');
    await connection.query('TRUNCATE TABLE workspace_members');
    await connection.query('TRUNCATE TABLE workspaces');
    await connection.query('TRUNCATE TABLE users');
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    connection.release();
  }
}

export async function closeTestDatabase(): Promise<void> {
  await closeDatabasePool();
}
