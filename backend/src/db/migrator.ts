import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql, { type Connection, type RowDataPacket } from 'mysql2/promise';
import { env } from '../config/env.js';

export const DEFAULT_MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'database',
  'migrations'
);

export type MigrationState = 'applied' | 'pending' | 'failed';

export interface MigrationFile {
  order: number;
  version: string;
  filePath: string;
  sql: string;
  checksum: string;
}

export interface MigrationRecordRow extends RowDataPacket {
  id: number;
  version: string;
  checksum: string;
  status: 'applied' | 'failed';
  error_message: string | null;
  execution_time_ms: number | null;
  applied_at: Date;
}

export interface MigrationStatusEntry {
  version: string;
  status: MigrationState;
  checksum: string;
  appliedAt: string | null;
  executionTimeMs: number | null;
  errorMessage: string | null;
}

export interface MigrationRunSummary {
  database: string;
  applied: string[];
  adopted: string[];
  skipped: string[];
}

export interface MigrationConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  migrationsDir?: string;
}

interface ColumnRow extends RowDataPacket {
  Collation: string | null;
}

interface TableExistsRow extends RowDataPacket {
  cnt: number;
}

interface LockRow extends RowDataPacket {
  acquired: number | null;
}

const MIGRATION_FILENAME_PATTERN = /^(\d+)_[a-z0-9_]+\.sql$/i;

function computeChecksum(sql: string): string {
  const normalized = sql.replace(/\r\n/g, '\n').trim();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function loadMigrations(
  migrationsDir: string = DEFAULT_MIGRATIONS_DIR
): MigrationFile[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory does not exist: ${migrationsDir}`);
  }

  const entries = fs.readdirSync(migrationsDir, { withFileTypes: true });
  const migrations: MigrationFile[] = [];
  const seenOrders = new Set<number>();

  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    if (entry.name.endsWith('.down.sql') || !entry.name.endsWith('.sql')) {
      continue;
    }

    const match = MIGRATION_FILENAME_PATTERN.exec(entry.name);
    if (!match || !match[1]) {
      throw new Error(
        `Invalid migration filename "${entry.name}". Expected "<number>_<description>.sql"`
      );
    }

    const order = Number(match[1]);
    if (seenOrders.has(order)) {
      throw new Error(`Duplicate migration sequence number ${order} (${entry.name})`);
    }
    seenOrders.add(order);

    const filePath = path.join(migrationsDir, entry.name);
    const sql = fs.readFileSync(filePath, 'utf8');
    if (!sql.trim()) {
      throw new Error(`Migration file "${entry.name}" is empty`);
    }

    migrations.push({
      order,
      version: entry.name,
      filePath,
      sql,
      checksum: computeChecksum(sql),
    });
  }

  migrations.sort((a, b) => a.order - b.order || a.version.localeCompare(b.version));
  return migrations;
}

async function openMigrationConnection(
  config: MigrationConnectionConfig
): Promise<Connection> {
  return mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    multipleStatements: true,
  });
}

async function hasMigrationsTable(
  connection: Connection,
  database: string
): Promise<boolean> {
  const [rows] = await connection.query<TableExistsRow[]>(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'schema_migrations'`,
    [database]
  );
  return Number(rows[0]?.cnt ?? 0) > 0;
}

async function ensureMigrationsTable(connection: Connection): Promise<void> {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      version VARCHAR(120) NOT NULL,
      checksum CHAR(64) NOT NULL,
      status ENUM('applied', 'failed') NOT NULL DEFAULT 'applied',
      error_message TEXT NULL,
      execution_time_ms INT UNSIGNED NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_schema_migrations_version (version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
}

async function withMigrationLock<T>(
  connection: Connection,
  database: string,
  fn: () => Promise<T>
): Promise<T> {
  const lockName = `linkforge_migrate_${database}`;
  const [rows] = await connection.query<LockRow[]>(
    'SELECT GET_LOCK(?, 10) AS acquired',
    [lockName]
  );

  if (Number(rows[0]?.acquired ?? 0) !== 1) {
    throw new Error(
      `Could not acquire migration lock "${lockName}". Another migration may be running.`
    );
  }

  try {
    return await fn();
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
  }
}

/**
 * Checks if legacy migration 001 (short_code utf8mb4_bin) was already applied
 * directly to the database before schema_migrations existed.
 */
async function isMigrationAlreadySatisfied(
  connection: Connection,
  migration: MigrationFile
): Promise<boolean> {
  if (migration.version !== '001_short_code_binary_collation.sql') {
    return false;
  }

  const [rows] = await connection.query<ColumnRow[]>(
    `SHOW FULL COLUMNS FROM links WHERE Field = 'short_code'`
  );
  return rows[0]?.Collation === 'utf8mb4_bin';
}

export function getDefaultMigrationConfig(): MigrationConnectionConfig {
  return {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    migrationsDir: DEFAULT_MIGRATIONS_DIR,
  };
}

/**
 * Read-only migration status report. Never creates tables or modifies data.
 */
export async function getMigrationStatus(
  config: MigrationConnectionConfig = getDefaultMigrationConfig()
): Promise<MigrationStatusEntry[]> {
  const migrations = loadMigrations(config.migrationsDir);
  const connection = await openMigrationConnection(config);

  try {
    const tableExists = await hasMigrationsTable(connection, config.database);
    const recordsByVersion = new Map<string, MigrationRecordRow>();

    if (tableExists) {
      const [rows] = await connection.query<MigrationRecordRow[]>(
        `SELECT id, version, checksum, status, error_message, execution_time_ms, applied_at
         FROM schema_migrations
         ORDER BY id ASC`
      );
      for (const row of rows) {
        recordsByVersion.set(row.version, row);
      }
    }

    return migrations.map((migration) => {
      const record = recordsByVersion.get(migration.version);
      if (!record) {
        return {
          version: migration.version,
          status: 'pending',
          checksum: migration.checksum,
          appliedAt: null,
          executionTimeMs: null,
          errorMessage: null,
        };
      }

      return {
        version: migration.version,
        status: record.status,
        checksum: record.checksum,
        appliedAt: new Date(record.applied_at).toISOString(),
        executionTimeMs:
          record.execution_time_ms !== null
            ? Number(record.execution_time_ms)
            : null,
        errorMessage: record.error_message,
      };
    });
  } finally {
    await connection.end();
  }
}

/**
 * Marks a known migration as applied without executing its SQL (for baselining
 * existing databases where the migration was already applied manually).
 */
export async function baselineMigration(
  version: string,
  config: MigrationConnectionConfig = getDefaultMigrationConfig()
): Promise<void> {
  const migrations = loadMigrations(config.migrationsDir);
  const target = migrations.find((m) => m.version === version);

  if (!target) {
    throw new Error(`Unknown migration version "${version}"`);
  }

  const connection = await openMigrationConnection(config);
  try {
    await withMigrationLock(connection, config.database, async () => {
      await ensureMigrationsTable(connection);

      const [existing] = await connection.query<MigrationRecordRow[]>(
        'SELECT id, status, checksum FROM schema_migrations WHERE version = ? LIMIT 1',
        [target.version]
      );

      const row = existing[0];
      if (row && row.status === 'applied') {
        if (row.checksum !== target.checksum) {
          throw new Error(
            `Migration "${target.version}" is already applied with a different checksum`
          );
        }
        return;
      }

      await connection.query(
        `INSERT INTO schema_migrations (version, checksum, status, error_message, execution_time_ms)
         VALUES (?, ?, 'applied', NULL, 0)
         ON DUPLICATE KEY UPDATE
           checksum = VALUES(checksum),
           status = 'applied',
           error_message = NULL,
           execution_time_ms = 0,
           applied_at = CURRENT_TIMESTAMP`,
        [target.version, target.checksum]
      );
    });
  } finally {
    await connection.end();
  }
}

/**
 * Executes pending migrations in strict numeric order with duplicate prevention,
 * checksum verification, advisory locking, and explicit failure recording.
 */
export async function runMigrations(
  config: MigrationConnectionConfig = getDefaultMigrationConfig()
): Promise<MigrationRunSummary> {
  const migrations = loadMigrations(config.migrationsDir);
  const connection = await openMigrationConnection(config);

  const applied: string[] = [];
  const adopted: string[] = [];
  const skipped: string[] = [];

  try {
    await withMigrationLock(connection, config.database, async () => {
      await ensureMigrationsTable(connection);

      const [rows] = await connection.query<MigrationRecordRow[]>(
        `SELECT id, version, checksum, status, error_message, execution_time_ms, applied_at
         FROM schema_migrations
         ORDER BY id ASC`
      );

      const recordsByVersion = new Map<string, MigrationRecordRow>();
      for (const row of rows) {
        recordsByVersion.set(row.version, row);
        if (row.status === 'failed') {
          throw new Error(
            `Previous migration "${row.version}" is in a failed state (${row.error_message ?? 'unknown error'}). Resolve it before running further migrations.`
          );
        }
      }

      for (const migration of migrations) {
        const existing = recordsByVersion.get(migration.version);
        if (existing) {
          if (existing.checksum !== migration.checksum) {
            throw new Error(
              `Checksum mismatch for already-applied migration "${migration.version}". Refusing to continue.`
            );
          }
          skipped.push(migration.version);
          continue;
        }

        if (await isMigrationAlreadySatisfied(connection, migration)) {
          await connection.query(
            `INSERT INTO schema_migrations (version, checksum, status, error_message, execution_time_ms)
             VALUES (?, ?, 'applied', NULL, 0)`,
            [migration.version, migration.checksum]
          );
          adopted.push(migration.version);
          continue;
        }

        const startTime = Date.now();
        try {
          await connection.query(migration.sql);
          const durationMs = Math.max(0, Date.now() - startTime);

          await connection.query(
            `INSERT INTO schema_migrations (version, checksum, status, error_message, execution_time_ms)
             VALUES (?, ?, 'applied', NULL, ?)`,
            [migration.version, migration.checksum, durationMs]
          );
          applied.push(migration.version);
        } catch (error) {
          const durationMs = Math.max(0, Date.now() - startTime);
          const errorMessage =
            error instanceof Error ? error.message : 'Unknown migration error';

          await connection.query(
            `INSERT INTO schema_migrations (version, checksum, status, error_message, execution_time_ms)
             VALUES (?, ?, 'failed', ?, ?)
             ON DUPLICATE KEY UPDATE
               checksum = VALUES(checksum),
               status = 'failed',
               error_message = VALUES(error_message),
               execution_time_ms = VALUES(execution_time_ms),
               applied_at = CURRENT_TIMESTAMP`,
            [migration.version, migration.checksum, errorMessage, durationMs]
          );

          throw new Error(
            `Migration "${migration.version}" failed: ${errorMessage}`
          );
        }
      }
    });

    return {
      database: config.database,
      applied,
      adopted,
      skipped,
    };
  } finally {
    await connection.end();
  }
}
