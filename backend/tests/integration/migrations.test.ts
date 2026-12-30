import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mysql, { type RowDataPacket } from 'mysql2/promise';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import {
  baselineMigration,
  DEFAULT_MIGRATIONS_DIR,
  getMigrationStatus,
  loadMigrations,
  runMigrations,
  type MigrationConnectionConfig,
} from '../../src/db/migrator.js';

const MIGRATION_TEST_DB = 'linkforge_migrations_test_db';

interface CountRow extends RowDataPacket {
  cnt: number;
}

interface ColumnRow extends RowDataPacket {
  Collation: string | null;
}

function getMigrationTestConfig(migrationsDir: string): MigrationConnectionConfig {
  return {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: MIGRATION_TEST_DB,
    migrationsDir,
  };
}

async function resetMigrationTestDb(): Promise<void> {
  const conn = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    multipleStatements: true,
  });

  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${MIGRATION_TEST_DB}\``);
    await conn.query(
      `CREATE DATABASE \`${MIGRATION_TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await conn.end();
  }
}

describe('Versioned Database Migration Infrastructure', () => {
  const tempDirs: string[] = [];

  function createTempMigrationsDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkforge-mig-'));
    tempDirs.push(dir);
    return dir;
  }

  beforeEach(async () => {
    await resetMigrationTestDb();
  });

  afterAll(async () => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }

    const conn = await mysql.createConnection({
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
    });
    try {
      await conn.query(`DROP DATABASE IF EXISTS \`${MIGRATION_TEST_DB}\``);
    } finally {
      await conn.end();
    }
  });

  it('ignores .down.sql files and sorts forward migrations by numeric order', () => {
    const dir = createTempMigrationsDir();
    fs.writeFileSync(path.join(dir, '010_tenth.sql'), 'SELECT 10;');
    fs.writeFileSync(path.join(dir, '002_second.sql'), 'SELECT 2;');
    fs.writeFileSync(path.join(dir, '001_first.sql'), 'SELECT 1;');
    fs.writeFileSync(path.join(dir, '001_first.down.sql'), 'SELECT 0;');

    const loaded = loadMigrations(dir);
    expect(loaded.map((m) => m.version)).toEqual([
      '001_first.sql',
      '002_second.sql',
      '010_tenth.sql',
    ]);
  });

  it('executes migrations in order, prevents duplicate runs, and detects checksum changes', async () => {
    const dir = createTempMigrationsDir();
    fs.writeFileSync(
      path.join(dir, '001_create_sample.sql'),
      `CREATE TABLE sample_items (id INT PRIMARY KEY AUTO_INCREMENT, label VARCHAR(100) NOT NULL);`
    );
    fs.writeFileSync(
      path.join(dir, '002_seed_sample.sql'),
      `INSERT INTO sample_items (label) VALUES ('preserved-row');`
    );

    const cfg = getMigrationTestConfig(dir);

    // Status before any run is read-only and should not create schema_migrations
    const initialStatus = await getMigrationStatus(cfg);
    expect(initialStatus.map((s) => s.status)).toEqual(['pending', 'pending']);

    const conn = await mysql.createConnection({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
    });

    try {
      const [tableCheck] = await conn.query<CountRow[]>(
        `SELECT COUNT(*) AS cnt FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'schema_migrations'`,
        [MIGRATION_TEST_DB]
      );
      expect(Number(tableCheck[0]?.cnt)).toBe(0);

      // First run applies both migrations
      const firstRun = await runMigrations(cfg);
      expect(firstRun.applied).toEqual([
        '001_create_sample.sql',
        '002_seed_sample.sql',
      ]);
      expect(firstRun.skipped).toEqual([]);

      // Second run prevents duplicate execution and preserves table data
      const secondRun = await runMigrations(cfg);
      expect(secondRun.applied).toEqual([]);
      expect(secondRun.skipped).toEqual([
        '001_create_sample.sql',
        '002_seed_sample.sql',
      ]);

      const [rows] = await conn.query<CountRow[]>(
        'SELECT COUNT(*) AS cnt FROM sample_items'
      );
      expect(Number(rows[0]?.cnt)).toBe(1);

      const postStatus = await getMigrationStatus(cfg);
      expect(postStatus.map((s) => s.status)).toEqual(['applied', 'applied']);

      // Modifying an already-applied migration raises a checksum mismatch error
      fs.writeFileSync(
        path.join(dir, '002_seed_sample.sql'),
        `INSERT INTO sample_items (label) VALUES ('tampered');`
      );
      await expect(runMigrations(cfg)).rejects.toThrow(/Checksum mismatch/);
    } finally {
      await conn.end();
    }
  });

  it('adopts already-applied 001_short_code_binary_collation.sql without re-running it and preserves existing data', async () => {
    const initSqlPath = path.resolve(
      import.meta.dirname,
      '..',
      '..',
      '..',
      'database',
      'init.sql'
    );
    const rawSql = fs
      .readFileSync(initSqlPath, 'utf8')
      .replace(/linkforge_db/g, MIGRATION_TEST_DB);

    const conn = await mysql.createConnection({
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      multipleStatements: true,
    });

    try {
      await conn.query(rawSql);
      await conn.query(`USE \`${MIGRATION_TEST_DB}\``);

      // Seed existing user, workspace, campaign, link, and click prior to tracking
      await conn.query(
        `INSERT INTO users (id, email, password_hash, full_name) VALUES (1, 'keep@linkforge.test', 'hash', 'Keep User')`
      );
      await conn.query(
        `INSERT INTO workspaces (id, name, slug, owner_id) VALUES (1, 'Keep WS', 'keep-ws', 1)`
      );
      await conn.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (1, 1, 'owner')`
      );
      await conn.query(
        `INSERT INTO campaigns (id, workspace_id, created_by, name) VALUES (1, 1, 1, 'Keep Campaign')`
      );
      await conn.query(
        `INSERT INTO links (id, workspace_id, campaign_id, created_by, short_code, original_url) VALUES (8, 1, 1, 1, '7bUGvoR', 'https://example.com')`
      );
      await conn.query(
        `INSERT INTO clicks (id, workspace_id, link_id) VALUES (2, 1, 8)`
      );

      const cfg = getMigrationTestConfig(DEFAULT_MIGRATIONS_DIR);
      const summary = await runMigrations(cfg);

      expect(summary.adopted).toEqual(['001_short_code_binary_collation.sql']);
      expect(summary.applied).toEqual([
        '002_workspace_invitations.sql',
        '003_invitation_email_tracking.sql',
      ]);

      const [cols] = await conn.query<ColumnRow[]>(
        `SHOW FULL COLUMNS FROM links WHERE Field = 'short_code'`
      );
      expect(cols[0]?.Collation).toBe('utf8mb4_bin');

      // Verify all existing records remain intact
      const [linkCnt] = await conn.query<CountRow[]>(
        `SELECT COUNT(*) AS cnt FROM links WHERE id = 8 AND short_code = '7bUGvoR'`
      );
      const [clickCnt] = await conn.query<CountRow[]>(
        `SELECT COUNT(*) AS cnt FROM clicks WHERE id = 2 AND link_id = 8`
      );
      expect(Number(linkCnt[0]?.cnt)).toBe(1);
      expect(Number(clickCnt[0]?.cnt)).toBe(1);
    } finally {
      await conn.end();
    }
  });

  it('records failed state and halts subsequent migrations on SQL error', async () => {
    const dir = createTempMigrationsDir();
    fs.writeFileSync(
      path.join(dir, '001_good.sql'),
      'CREATE TABLE good_table (id INT PRIMARY KEY);'
    );
    fs.writeFileSync(
      path.join(dir, '002_broken.sql'),
      'ALTER TABLE non_existent_table ADD COLUMN foo INT;'
    );
    fs.writeFileSync(
      path.join(dir, '003_never_runs.sql'),
      'CREATE TABLE should_not_exist (id INT PRIMARY KEY);'
    );

    const cfg = getMigrationTestConfig(dir);
    await expect(runMigrations(cfg)).rejects.toThrow(/002_broken\.sql/);

    const status = await getMigrationStatus(cfg);
    expect(status[0]?.status).toBe('applied');
    expect(status[1]?.status).toBe('failed');
    expect(status[1]?.errorMessage).toBeTruthy();
    expect(status[2]?.status).toBe('pending');

    // Subsequent runs refuse to continue while 002_broken.sql is failed
    await expect(runMigrations(cfg)).rejects.toThrow(/in a failed state/);

    // Explicit baseline clears/marks a manually resolved migration if needed
    await baselineMigration('002_broken.sql', cfg);
    const afterBaseline = await runMigrations(cfg);
    expect(afterBaseline.applied).toEqual(['003_never_runs.sql']);
  });
});
